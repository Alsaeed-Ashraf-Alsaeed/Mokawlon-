// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../catalogue/spec_field.dart' show isOtherAnswer, kOtherOption, kOtherTextMax, otherAnswer, withoutOtherForbidden;
import '../form_number_text.dart';
import '../models/listing_model.dart' show ListingPriceUnit, ListingPriceUnitTimed;
import 'listing_schema.dart';
import 'listing_words.dart';
import '../text_cut.dart' show codePointCount;
import '../../logic/moderation/content_filter.dart';
import '../../ui/widgets/notifications/arabic_relative_time.dart' show arabicFullDate;

// What the publish form decides, as plain functions of what the seller has picked (goods plan §2, §3.1, §3.3, §5.3, §10). The form draws the answers and holds none of
// the rules, so a test asks each one without a widget, and a mutation can change one and watch it fail.

// ---------------------------------------------------------------- step 1

/// The chips of step 1 a type offers (§3.1), in the order they are drawn: «للبيع», «للإيجار» (only a type that is rented), «مطلوب».
List<ListingOfferChoice> offerChoicesFor(ListingTypeSpec spec) => <ListingOfferChoice>[
      if (spec.offerTypes.contains(ListingOfferType.sale)) ListingOfferChoice.sale,
      if (spec.offerTypes.contains(ListingOfferType.rent)) ListingOfferChoice.rent,
      if (spec.offerTypes.contains(ListingOfferType.wantedBuy) || spec.offerTypes.contains(ListingOfferType.wantedRent)) ListingOfferChoice.wanted,
    ];

/// Whether the type is hired: it has the offer «للإيجار», and so «استئجار» after «مطلوب».
bool typeIsRented(ListingTypeSpec spec) => spec.offerTypes.contains(ListingOfferType.rent);

/// The two ways to want a type, in the order the chips are drawn: the buying, then (a type that is rented) the hiring.
List<ListingOfferType> wantedKindsFor(ListingTypeSpec spec) => <ListingOfferType>[
      if (spec.offerTypes.contains(ListingOfferType.wantedBuy)) ListingOfferType.wantedBuy,
      if (spec.offerTypes.contains(ListingOfferType.wantedRent)) ListingOfferType.wantedRent,
    ];

/// The stored offer a chip makes, or null while a second question («ماذا تطلب؟») is still to be answered: a type that is never rented has only one way to
/// be wanted, so picking «مطلوب» is already «مطلوب للشراء».
ListingOfferType? offerForChoice(ListingTypeSpec spec, ListingOfferChoice choice) {
  switch (choice) {
    case ListingOfferChoice.sale:
      return ListingOfferType.sale;
    case ListingOfferChoice.rent:
      return ListingOfferType.rent;
    case ListingOfferChoice.wanted:
      final List<ListingOfferType> kinds = wantedKindsFor(spec);
      return kinds.length == 1 ? kinds.single : null;
  }
}

/// The chip a stored offer is under.
ListingOfferChoice choiceOfOffer(ListingOfferType offer) {
  switch (listingModeOf(offer)) {
    case ListingMode.sale:
      return ListingOfferChoice.sale;
    case ListingMode.rent:
      return ListingOfferChoice.rent;
    case ListingMode.wantedBuy:
    case ListingMode.wantedRent:
      return ListingOfferChoice.wanted;
  }
}

/// A unit this type is sold in when it is sold in one only («وحدة» for a machine, «متر مكعب» for ready-mix): picked for the seller, and said so.
String? onlyUnitOf(ListingTypeSpec spec) => spec.units.length == 1 ? spec.units.single : null;

// ---------------------------------------------------------------- step 2 and step 3

/// Questions step 3 asks UNDER THE UNIT, worded with it (§5.3): what the quantity is made of. The catalogue keeps them in step 2's lists; they are asked here.
class _UnitBound {
  const _UnitBound(this.key, this.units, this.label);

  final String key;

  /// The units this question makes sense for.
  final Set<String> units;

  /// The question, worded with the unit: «عدد القطع في الكرتون الواحد».
  final String Function(String unit) label;
}

final List<_UnitBound> _unitBound = <_UnitBound>[
  _UnitBound('palletCount', <String>{'طبلية'}, (String u) => 'عدد الأكياس في الطبلية الواحدة'),
  _UnitBound('piecesPerUnit', <String>{'طبلية', 'كرتون', 'طقم', 'علبة'}, (String u) => 'عدد القطع في ${listingUnitEach(u)}'),
  // «طبلية» is here for the four bag types only: [unitBoundFieldsFor] skips it for a type that does not count pallets in bags. A pallet's bag is «الكيس الواحد», never «الطبلية الواحدة».
  _UnitBound('packageWeight', <String>{'كيس', 'علبة', 'كرتون', 'طبلية'}, (String u) => 'وزن ${listingUnitEach(u == _palletUnit ? 'كيس' : u)}'),
  _UnitBound('packageVolumeL', <String>{'علبة', 'كرتون'}, (String u) => 'حجم ${listingUnitEach(u)}'),
  _UnitBound('coveragePerUnit', <String>{'لتر', 'جالون', 'علبة', 'برميل'}, (String u) => 'التغطية لكل ${listingUnitPill(u)}'),
  _UnitBound('areaPerBox', <String>{'كرتون'}, (String u) => 'المساحة في ${listingUnitEach(u)}'),
  _UnitBound('packaging', <String>{'طن'}, (String u) => 'طريقة التعبئة'),
];

/// The unit-bound questions a type declares, by key.
final Set<String> kUnitBoundKeys = <String>{for (final _UnitBound b in _unitBound) b.key};

/// «عدد القطع في الوحدة» (the first of [kUnitFields]) and «عدد الأكياس في الطبلية», which the four bag types (cement, ready-mix mortar, gypsum, tile adhesive) declare.
const String _piecesPerUnitKey = 'piecesPerUnit';
const String _palletCountKey = 'palletCount';

/// «طبلية», the one unit under which both of those are asked.
const String _palletUnit = 'طبلية';

/// Whether the type declares «عدد الأكياس في الطبلية»: what a pallet holds is counted in bags, so «عدد القطع» under the same pallet is not asked of it.
bool _countsPallets(ListingTypeSpec spec) => spec.fields.any((SpecField f) => f.key == _palletCountKey);

/// The two questions that asked a minimum again: ready-mix's «أقل كمية للصبة» and asphalt's «أقل كمية للتوريد». Step 3's «أقل كمية للطلب» is the one (§5.3).
/// Retired from the form, kept in the catalogue for the rows that answered them.
const Set<String> kRetiredMinimumKeys = <String>{'minPourM3', 'minLoadTon'};

// The price terms (§3.3): what the price includes and how it is paid, asked UNDER the price and not before it. The keys do not change.
const List<String> _saleTerms = <String>['deliveryIncluded', 'installationIncluded', 'paymentTerms'];
const List<String> _rentTerms = <String>['transportIncluded', 'rentDeposit', 'paymentTerms'];
const List<String> _wantedTerms = <String>['paymentTerms'];

List<String> _termKeys(ListingMode mode) {
  switch (mode) {
    case ListingMode.sale:
      return _saleTerms;
    case ListingMode.rent:
      return _rentTerms;
    case ListingMode.wantedBuy:
    case ListingMode.wantedRent:
      return _wantedTerms;
  }
}

/// Whether a seller's answer to «نطاق التوصيل» offers delivery at all, which is when «السعر شامل التوصيل» can be asked.
bool deliveryIsOffered(Map<String, dynamic> specs) {
  final Object? scope = specs['deliveryScope'];
  return scope is String && scope.trim().isNotEmpty && scope != 'بدون توصيل';
}

/// Whether a seller's answer to «نطاق التوصيل» (a hire's «نطاق الخدمة») says there is NO delivery: «بدون توصيل». A price term about the delivery (a hire's «النقل إلى الموقع مشمول») is then
/// not asked: there is nothing for the price to include.
bool deliveryIsNone(Map<String, dynamic> specs) {
  final Object? scope = specs['deliveryScope'];
  return scope is String && scope.trim() == 'بدون توصيل';
}

SpecField _worded(SpecField f, {String? label, List<String>? options, bool? required, List<String>? retired, String? hint, num? max}) => SpecField(
      key: f.key,
      label: label ?? f.label,
      kind: f.kind,
      options: options ?? f.options,
      unit: f.unit,
      min: f.min,
      max: max ?? f.max,
      required: required ?? f.required,
      hint: hint ?? f.hint,
      offers: f.offers,
      whenTrue: f.whenTrue,
      forWanted: f.forWanted,
      retired: retired ?? f.retired,
    );

SpecField? _declared(ListingTypeSpec spec, ListingOfferType offer, String key) {
  for (final SpecField f in askedFor(spec, offer)) {
    if (f.key == key) return f;
  }
  return null;
}

// ---------------------------------------------------------------- what the form asks, per mode (§5.2)

/// The two types of the equipment family that are not scaffolding, formwork or shoring and still have no engine or motor of their own: a caravan or site office is towed and
/// lifted, and a surveyor's instrument runs on a battery and is read by its user. Each is hired for what it is, with no driver and no fuel. Every other type of the family
/// with an engine, a motor or a driver is IN, and so is every «أخرى» type of it: an unknown machine is not told it has no engine.
const Set<String> _typesWithoutAnEngine = <String>{'portableCabin', 'surveyEquipment'};

/// Whether the type has an ENGINE of its own, one that burns fuel or needs a driver (§5.2, S21): the equipment family less its scaffolding, formwork and shoring (a scaffold is
/// put up, not driven) and less [_typesWithoutAnEngine], plus the generators of the electrical group (41 types). It decides two things, always together: the machine block's
/// engine questions ([kEngineQuestionKeys]) and the hire's operator, shift and fuel. The rest of the machine block is asked of the whole equipment family.
bool typeHasEngine(ListingTypeSpec spec) =>
    spec.key == 'generatorSet' || (spec.group.family == ListingFamily.equipment && spec.group != ListingGroup.shoring && !_typesWithoutAnEngine.contains(spec.key));

/// The four questions of the machine block that describe an engine: «ساعات التشغيل», «مصدر الطاقة», «الرقم التسلسلي (الشاصي)» and «مسجّلة في مركز تنظيم المعدات الثقيلة». A type with
/// no engine ([typeHasEngine]) is not asked them in any mode; «سنة الصنع», «صلاحية شهادة الفحص الدوري», «حالة الصيانة» and «إثبات الملكية» stay asked of the whole equipment family.
const Set<String> kEngineQuestionKeys = <String>{'operatingHours', 'powerSource', 'serialNumber', 'hercRegistered'};

/// The latest «سنة الصنع» the form takes: next year's, because a model of the coming year is already on sale in the autumn. The catalogue keeps its 2100 for the server.
int listingMaxManufactureYear([DateTime? now]) => (now ?? DateTime.now()).year + 1;

/// The label the last type of every group carries: «أخرى», on its own (27 types).
const String kOtherTypeLabel = 'أخرى';

/// The title of step 2 (§3.2): «مواصفات {الصنف}». An «أخرى» type is not called «أخرى» there («مواصفات أخرى» says nothing about the seller's own item): it reads «مواصفات صنفك».
String listingStepTwoTitle(ListingTypeSpec spec) => 'مواصفات ${spec.label == kOtherTypeLabel ? 'صنفك' : spec.label}';

/// What the line under the title speaks of: the type's label, and for an «أخرى» type «صنفك من {القسم}», the group the seller picked it in. A group that is itself only «أخرى», or
/// starts with it, is not said («أسئلة عن صنفك من أخرى» is the same wording again): that line speaks of «صنفك» alone.
String listingStepTwoSubject(ListingTypeSpec spec) => spec.label == kOtherTypeLabel ? listingOtherTypeSubject(spec.group.label) : spec.label;

/// The label of the one group that names no section: «أسئلة عن صنفك من غير مصنّف» tells the seller nothing, so the «أخرى» type of that group speaks of «صنفك» alone.
const String kUnclassifiedGroupLabel = 'غير مصنّف';

/// «صنفك من {القسم}» for the group [groupLabel], or «صنفك» when the group is itself only «أخرى», starts with it, or is [kUnclassifiedGroupLabel].
String listingOtherTypeSubject(String groupLabel) {
  final String group = groupLabel.trim();
  return group.isEmpty || group.startsWith(kOtherTypeLabel) || group == kUnclassifiedGroupLabel ? 'صنفك' : 'صنفك من $group';
}

/// The three questions a wish never asks (§5.2): a wish has no batch, no shelf life and nothing installed in its price.
const Set<String> _wantedNeverAsks = <String>{'batchDate', 'shelfLifeMonths', 'installationIncluded'};

/// The questions a TYPE declares and the form never asks it (goods catalogue C1): type -> question -> the modes it is never asked in, `null` for every mode. The catalogue keeps every one of these declarations (the seed, the
/// server and an old app are untouched, and a row that answered one still shows it on its page), so the question is dropped HERE, once, in [askedFor]: the form draws, checks, counts and sends the same set, and an edit save drops
/// a stored answer to it. A row below is a question the type cannot have (a bulldozer has no bucket, a tower crane stands on a site and is never worked indoors), or one a neighbouring question already asks (a rebar's «القطر» is the chip, its «الدرجة» the chips, and its thickness is not a
/// bar's). Reversible by deleting a row. The piecesPerUnit rule of a type that counts pallets is not a row: see the `kUnitFields` loop of [askedFor].
const Map<String, Map<String, Set<ListingMode>?>> kNeverAskedOfType = <String, Map<String, Set<ListingMode>?>>{
  'rebar': <String, Set<ListingMode>?>{'gradeText': null, 'diameterMm': null, 'thicknessMm': null},
  'wireMesh': <String, Set<ListingMode>?>{'thicknessMm': null},
  'solarSystem': <String, Set<ListingMode>?>{'powerSource': null},
  'bulldozer': <String, Set<ListingMode>?>{'bucketCapacityM3': null},
  'grader': <String, Set<ListingMode>?>{'bucketCapacityM3': null},
  'roller': <String, Set<ListingMode>?>{'bucketCapacityM3': null, 'attachmentsIncluded': null},
  'crusherScreen': <String, Set<ListingMode>?>{'bucketCapacityM3': null, 'attachmentsIncluded': null, 'cabinAc': null},
  // «رقم القطعة» of the eight types that declare it is not asked in step 2: the one box that asks it is «الموديل أو رقم القطعة» of step 5 (`model`; goods catalogue C3). An old row's number folds into that box on open
  // ([_foldPartNumberOnOpen]), or, where it cannot, is still ASKED of that row alone (the `held` of [askedFor]).
  'equipmentAttachment': <String, Set<ListingMode>?>{'partNumber': null},
  'engineParts': <String, Set<ListingMode>?>{'partNumber': null},
  'hydraulicParts': <String, Set<ListingMode>?>{'partNumber': null},
  'electricalParts': <String, Set<ListingMode>?>{'partNumber': null},
  'transmissionParts': <String, Set<ListingMode>?>{'partNumber': null},
  'filtersOils': <String, Set<ListingMode>?>{'testedWorking': null, 'partNumber': null},
  'tyresWheels': <String, Set<ListingMode>?>{'testedWorking': null, 'partNumber': null},
  'undercarriage': <String, Set<ListingMode>?>{'testedWorking': null, 'partNumber': null},
  'concreteBlock': <String, Set<ListingMode>?>{'dimensions': null},
  'interlockPavers': <String, Set<ListingMode>?>{'solidHollow': null, 'insulated': null},
  // «التركيب والفك مشمول» of a wish to BUY says what «نطاق الطلب» («توريد وتركيب») already says; a wish to hire keeps it.
  'towerCrane': <String, Set<ListingMode>?>{'outriggers': null, 'reachMeters': null, 'indoorUse': null, 'erectionIncluded': <ListingMode>{ListingMode.wantedBuy}},
  'hoistWinch': <String, Set<ListingMode>?>{'outriggers': null, 'cabinAc': null},
  'scissorLift': <String, Set<ListingMode>?>{'cabinAc': null},
  'manLift': <String, Set<ListingMode>?>{'cabinAc': null},
  // «مصدر الطاقة» of a demolition hammer is not asked: «طريقة التشغيل» (`hammerDrive`) asks what the hammer works by with the chips it has (goods catalogue C4). An old row's kind («هوائية», «هيدروليكية») or «بنزين» folds into it on open where the old answers say one chip and no second word ([_foldHammerOnOpen]).
  'demolitionHammer': <String, Set<ListingMode>?>{'powerSource': null},
};

/// Whether [kNeverAskedOfType] says the type [type] is never asked [key] in [mode].
bool _neverAskedOfType(String type, String key, ListingMode mode) {
  final Map<String, Set<ListingMode>?>? ofType = kNeverAskedOfType[type];
  if (ofType == null || !ofType.containsKey(key)) return false;
  final Set<ListingMode>? modes = ofType[key];
  return modes == null || modes.contains(mode);
}

/// The chips a type is never offered under a question and the sentence the question then says: [chips] are options the catalogue keeps (and `retired` hides), [hint] is the sentence under the question, `null` for the declaration's.
typedef RetiredChipsRow = ({List<String> chips, String? hint});

// «مصدر الطاقة» (goods C5a, and B18's three new chips «غاز», «بطارية (شحن)», «طاقة شمسية», hidden from every type that is not sold with them).
const RetiredChipsRow _noHand = (chips: <String>['يدوي', 'غاز', 'بطارية (شحن)', 'طاقة شمسية'], hint: null);
const RetiredChipsRow _noHandNoElectricity = (chips: <String>['يدوي', 'كهرباء', 'غاز', 'بطارية (شحن)', 'طاقة شمسية'], hint: kPowerSourceFuelHint);
const RetiredChipsRow _noHandNoElectricityTowed = (chips: <String>['يدوي', 'كهرباء', 'غاز', 'بطارية (شحن)', 'طاقة شمسية'], hint: kPowerSourceTowedHint);
/// A power tool: corded («كهرباء») or cordless («بطارية (شحن)»), or an engine; never by hand, gas or the sun.
const RetiredChipsRow _toolNoHand = (chips: <String>['يدوي', 'غاز', 'طاقة شمسية'], hint: null);
/// A lighting tower: an engine, the mains, or a solar panel; never by hand, gas or a battery alone.
const RetiredChipsRow _lightNoHand = (chips: <String>['يدوي', 'غاز', 'بطارية (شحن)'], hint: null);
/// A forklift: diesel, petrol, gas or electric (its trade word for the battery machine is «كهرباء»), or by hand; never the sun.
const RetiredChipsRow _forkliftPower = (chips: <String>['بطارية (شحن)', 'طاقة شمسية'], hint: null);
/// A water pump: an engine, the mains, a solar panel (a solar submersible) or by hand; never gas or a battery.
const RetiredChipsRow _pumpPower = (chips: <String>['غاز', 'بطارية (شحن)'], hint: null);
/// A hoist, a gantry crane, a rebar machine: what they were offered before B18, none of its three chips.
const RetiredChipsRow _noNewPower = (chips: <String>['غاز', 'بطارية (شحن)', 'طاقة شمسية'], hint: null);

// «نوع الجر» (goods B17): the declaration offers «عجل»، «جنزير»، «ثابت»، «مقطورة» to 17 machines, so a forklift was offered a trailer and a grader tracks. Each row hides
// what NO machine of the type is sold with, and says words that name no hidden chip (the declaration's names «ثابت أو مقطورة»). The question is optional, so nothing
// fills its first chip, and a tower crane or a hoist may hide «عجل».
/// A machine that moves under its own power on wheels or tracks: never fixed in place, never towed.
const RetiredChipsRow _driveSelfMoving = (chips: <String>['ثابت', 'مقطورة'], hint: kDriveTypeSelfHint);
/// The same on wheels alone: a backhoe loader, a grader, a forklift, a telehandler.
const RetiredChipsRow _driveWheelsOnly = (chips: <String>['جنزير', 'ثابت', 'مقطورة'], hint: kDriveTypeSelfHint);
/// A roller: on its own wheels or drums, or a towed roller; never on tracks, never fixed.
const RetiredChipsRow _driveRollsOrIsTowed = (chips: <String>['جنزير', 'ثابت'], hint: kDriveTypeTowedHint);
/// A boom lift: on wheels, on tracks, or on a towed trailer; never fixed.
const RetiredChipsRow _driveNeverFixed = (chips: <String>['ثابت'], hint: kDriveTypeTowedHint);
/// A tower crane: erected where it works, or a self-erecting one towed on its own axles; it never drives on wheels or tracks (a rail-mounted one is «أخرى»).
const RetiredChipsRow _driveStandsOrIsTowed = (chips: <String>['عجل', 'جنزير'], hint: kDriveTypeStandsHint);
/// A hoist or a building lift: fixed where it works.
const RetiredChipsRow _driveStands = (chips: <String>['عجل', 'جنزير', 'مقطورة'], hint: kDriveTypeFixedHint);

/// The chips of a question a TYPE is never offered, because no machine of the type is sold with them (goods catalogue C5a): type -> question -> [RetiredChipsRow]. «مصدر الطاقة» of the machine block offered every engine type the same six chips, so an excavator was
/// offered «يدوي» and a bulldozer «كهرباء». A row is read once, in [askedFor], which hides the chips (`retired`) and says the row's hint when it has one. The catalogue keeps every chip (the seed, the server and an old app are untouched; the generator set's own
/// declaration retires its own the same way, C2 and B18, and so has no row), a stored answer stays valid, is drawn selected on an edit and a draft, and is sent back. 24 types retire «يدوي»; 7 diesel-only classes (no battery or electric model of them is known to be sold) retire
/// «يدوي» and «كهرباء». Since goods B18 the question has nine chips: «غاز» is offered to a forklift (and the generator set, whose declaration retires the rest), «بطارية (شحن)» to a power tool, «طاقة شمسية» to a lighting tower
/// and a water pump; every other row hides the three. A type with no «مصدر الطاقة» row offers all nine: the six «أخرى» types asked it, unknown machines. A type new to the question is in neither the table nor that list until
/// somebody decides what it is sold with: `goods_power_source_test.dart` fails until then. The trade facts are the plan's (PLAN-C5 v2; the goods lead's R37/R38), not verified on the market. Reversible by deleting a row.
/// «نوع الجر» (goods B17): 16 of the 17 machines that ask it hide the chips they are not sold with (a crusher, sold tracked, wheeled, towed and fixed, has no row); a type new to the
/// question fails `goods_drive_type_test.dart` the same way. The trade facts are the goods lead's (goods/catalogue/b17/PLAN.md), not verified on the market.
const Map<String, Map<String, RetiredChipsRow>> kRetiredChipsOfType = <String, Map<String, RetiredChipsRow>>{
  'excavator': <String, RetiredChipsRow>{'powerSource': _noHand, 'driveType': _driveSelfMoving},
  'wheelLoader': <String, RetiredChipsRow>{'powerSource': _noHand, 'driveType': _driveSelfMoving},
  'backhoeLoader': <String, RetiredChipsRow>{'powerSource': _noHand, 'driveType': _driveWheelsOnly},
  'skidSteer': <String, RetiredChipsRow>{'powerSource': _noHand, 'driveType': _driveSelfMoving},
  'roller': <String, RetiredChipsRow>{'powerSource': _noHand, 'driveType': _driveRollsOrIsTowed},
  'pilingRig': <String, RetiredChipsRow>{'powerSource': _noHand, 'driveType': _driveSelfMoving},
  'crusherScreen': <String, RetiredChipsRow>{'powerSource': _noHand},
  'batchPlant': <String, RetiredChipsRow>{'powerSource': _noHand},
  'asphaltPlant': <String, RetiredChipsRow>{'powerSource': _noHand},
  'mobileCrane': <String, RetiredChipsRow>{'powerSource': _noHand, 'driveType': _driveSelfMoving},
  'towerCrane': <String, RetiredChipsRow>{'powerSource': _noHand, 'driveType': _driveStandsOrIsTowed},
  'manLift': <String, RetiredChipsRow>{'powerSource': _noHand, 'driveType': _driveNeverFixed},
  'scissorLift': <String, RetiredChipsRow>{'powerSource': _noHand, 'driveType': _driveSelfMoving},
  'telehandler': <String, RetiredChipsRow>{'powerSource': _noHand, 'driveType': _driveWheelsOnly},
  'airCompressor': <String, RetiredChipsRow>{'powerSource': _noHand},
  'concreteMixer': <String, RetiredChipsRow>{'powerSource': _noHand},
  'weldingMachine': <String, RetiredChipsRow>{'powerSource': _noHand},
  'lightingTower': <String, RetiredChipsRow>{'powerSource': _lightNoHand},
  'dewateringPump': <String, RetiredChipsRow>{'powerSource': _noHand},
  'dumpTruck': <String, RetiredChipsRow>{'powerSource': _noHand},
  'mixerTruck': <String, RetiredChipsRow>{'powerSource': _noHand},
  'concretePumpTruck': <String, RetiredChipsRow>{'powerSource': _noHand},
  'vacuumTruck': <String, RetiredChipsRow>{'powerSource': _noHand},
  'powerTool': <String, RetiredChipsRow>{'powerSource': _toolNoHand},
  'bulldozer': <String, RetiredChipsRow>{'powerSource': _noHandNoElectricity, 'driveType': _driveSelfMoving},
  'grader': <String, RetiredChipsRow>{'powerSource': _noHandNoElectricity, 'driveType': _driveWheelsOnly},
  'asphaltPaver': <String, RetiredChipsRow>{'powerSource': _noHandNoElectricity, 'driveType': _driveSelfMoving},
  'waterTanker': <String, RetiredChipsRow>{'powerSource': _noHandNoElectricity},
  'lowbedTrailer': <String, RetiredChipsRow>{'powerSource': _noHandNoElectricityTowed},
  'flatbedTruck': <String, RetiredChipsRow>{'powerSource': _noHandNoElectricity},
  'fuelTanker': <String, RetiredChipsRow>{'powerSource': _noHandNoElectricity},
  // Offered the hand chip too (a forklift and a hoist are also worked by hand; C5a), and B18's chips each where it is sold.
  'forklift': <String, RetiredChipsRow>{'powerSource': _forkliftPower, 'driveType': _driveWheelsOnly},
  'hoistWinch': <String, RetiredChipsRow>{'powerSource': _noNewPower, 'driveType': _driveStands},
  'gantryCrane': <String, RetiredChipsRow>{'powerSource': _noNewPower},
  'rebarMachine': <String, RetiredChipsRow>{'powerSource': _noNewPower},
  'waterPump': <String, RetiredChipsRow>{'powerSource': _pumpPower},
};

/// [f] as [type] is asked it: the chips [kRetiredChipsOfType] hides added to the ones the declaration already retires, and the row's hint said in place of the declaration's when it has one.
SpecField _retiredOfType(String type, SpecField f) {
  final RetiredChipsRow? row = kRetiredChipsOfType[type]?[f.key];
  return row == null ? f : _worded(f, retired: <String>[...f.retired, ...row.chips], hint: row.hint);
}

/// What a hire never asks of a type with no engine ([typeHasEngine]): no operator, no shift, no fuel.
const Set<String> _machineOnlyRentKeys = <String>{'withOperator', 'shiftHours', 'fuelResponsibility'};

/// «مشمول», the answer of «التركيب والفك» an old yes to «التركيب والفك مشمول» opens as (the first option of the question).
const String kInstallDismantleIncluded = 'مشمول';

/// The sentence under «نطاق الخدمة», the hire's name for «نطاق التوصيل» (§5.2).
const String kRentServiceScopeLabel = 'نطاق الخدمة';
const String kRentServiceScopeHint = 'إلى أين تنقل المعدة للمستأجر';

/// The sentence under «مصدر الطاقة» of six of the seven diesel-class machines ([kRetiredChipsOfType]; a lowbed trailer says [kPowerSourceTowedHint]): they are not offered «كهرباء», so the catalogue's «الوقود أو الكهرباء التي يعمل بها» would name a chip that is not there (goods catalogue C5a).
const String kPowerSourceFuelHint = 'الوقود الذي يشغّل المحرك، كما في بيانات الصانع';

/// The same under a lowbed trailer's: a trailer sold on its own has no engine, so the sentence is the tractor's fuel and says the question may be left empty (nothing of the machine block is required).
const String kPowerSourceTowedHint = 'وقود محرك الرأس القاطر، واتركه فارغًا للمقطورة وحدها';

/// The sentences under «نوع الجر» of the machines that hide some of its chips (goods B17, [kRetiredChipsOfType]): each names only chips it still offers. The catalogue's own
/// («ما تسير عليه المعدة بنفسها، وثابت أو مقطورة إن كانت لا تسير») stays for a crusher, which is offered all four.
const String kDriveTypeSelfHint = 'ما تسير عليه المعدة بنفسها';
const String kDriveTypeTowedHint = 'ما تسير عليه المعدة بنفسها، أو مقطورة إن كانت تُجر';
const String kDriveTypeStandsHint = 'ثابت إن كانت تُركّب في مكانها، أو مقطورة إن كانت تُجر';
const String kDriveTypeFixedHint = 'ثابت إن كانت تُركّب في مكانها';

/// «الحالة» of a wish (§5.2): what the person would take.
const String kWantedConditionLabel = 'الحالة المقبولة';
/// The sentence under it (B8d): the catalogue's one for «الحالة» says what «جديد» and «مجدّد» are, to a person who describes what he HAS; a wish describes what it would take, so it says that, and that «أي حالة» is the answer when it makes no difference.
const String kWantedConditionHint = 'الحالة التي تقبلها، واختر «أي حالة» إن كانت لا تهمك';

/// The sentence under «الحالة» of a HIRE (B8d fix): the catalogue's one is a sale's and explains «فائض مشروع» and «مجدّد», but a hire offers no «فائض مشروع» (nor «سكراب»), so it keeps the words that explain «جديد» and «مجدّد».
const String kRentConditionHint = 'جديد لم يُستعمل أبدًا، ومجدّد أُعيد تأهيله بعد الاستعمال';

/// «صفة المعلن» of a WISH (B8d fix): the catalogue's hint tells a seller not to answer with the maker's kind; a person who wants something has no maker to confuse himself with, so it says whose kind it is and gives examples. A sale and a hire keep the catalogue's.
const String kWantedSellerKindHint = 'صفتك أنت كصاحب الطلب، مثل مقاول أو مصنع أو فرد';

/// The sentence under «التوفر» of a HIRE (B8d): the catalogue's one for a sale names the shipment on its way, which a hire has no answer for (it offers «متوفر الآن», «متوفر حسب الطلب» and «أخرى»), and the hand-over of a sale.
const String kRentAvailabilityHint = 'جاهزة عندك للتأجير، أو تجهّزها للمستأجر بعد الطلب';

/// «سنة الصنع» of a wish: the oldest model it accepts.
const String kWantedYearLabel = 'سنة الصنع (من)';
/// The sentence under it: a wish has no plate to read, so it says what the number is. A sale and a hire keep the catalogue's hint, which tells the seller where to read it.
const String kWantedYearHint = 'أقدم سنة صنع تقبلها، مثل 2018';

/// «نطاق الطلب» of a wish to hire: who drives it. «مطلوب التوصيل للموقع» of the same wish: who brings it.
const String kWantedOperatorLabel = 'المشغّل';
const String kWantedBringLabel = 'مطلوب نقلها للموقع';
/// The sentences under those two (B8d): «نطاق الطلب» of a buy asks whether the supplier also fits it, which a hire has no answer for (its own question is who drives the machine), and «مطلوب التوصيل للموقع» says the order reaches the person in the site, where a hire's says the machine does and the person need not carry it.
const String kWantedOperatorHint = 'هل تريدها مع مشغّل من المؤجّر، أم تشغّلها بنفسك';
const String kWantedBringHint = 'نعم إذا كنت لا تريد نقل المعدة بنفسك إلى موقعك';

/// What a WISH reads under a question whose sale sentence tells the person where to READ the answer (goods D2): a plate, a bag, a box, a catalogue, a certificate or a lab report of a thing a
/// person who wants it does not have yet. Sale sentence -> the wish's, read once, in [askedFor], in the two wish modes only; a sale and a hire keep the catalogue's. Keyed by the SENTENCE, so every
/// type that shares a declaration reads one wording, and a key with two sentences (a pipe's wall and a piece's «السماكة») maps each. Each says what to want or accept, with the unit and the example the
/// sale's had: a number with a good direction is a bound («أقل مقاومة تقبلها», «أعلى نسبة تقبلها»), a size or a kind is the one needed. Three still name a certificate (the wish asks FOR it: «سابر» is
/// the owner's wording, 6 Dec 2026), and two still name a plate, of the person's OWN machine or tyre. A sale sentence that changes leaves its row unread and the wish reading the plate again:
/// `goods_wish_hints_test.dart` fails then.
const Map<String, String> kWishHintOf = <String, String>{
  'كما هو مكتوب على الكيس أو في بيانات المصنع': 'الذي يناسب عملك أو تحدده مواصفة المشروع', // cementType
  'مكتوبة على الكيس، مثل 42.5N': 'الرتبة التي تحتاجها، مثل 42.5N', // strengthClass
  'نعم إن كانت له شهادة من هيئة المواصفات السعودية': 'نعم إن طلبته بشهادة من هيئة المواصفات السعودية', // sasoCertified
  'الرقم المكتوب على شهادة المنتج الصادرة عبر منصة سابر': 'اتركه فارغًا إلا إن كنت تطلب منتجًا برقم شهادة سابر بعينه', // saberCert
  'الغالب على المنتج، مع رقمه إن كان له رقم في كتالوج المصنّع': 'الذي تريده للمنتج، مع رقمه إن طلبت لونًا من مصنع بعينه', // colour
  'كما في تقرير فحص القطعة بالمختبر، مثل 70': 'أقل مقاومة تقبلها في فحص المختبر، مثل 70', // compressiveStrength
  'نسبة وزن الماء الذي تمتصه القطعة إلى وزنها، من تقرير الفحص': 'أعلى نسبة تقبلها لوزن ما تمتصه القطعة من الماء إلى وزنها', // waterAbsorption
  'مختومة على السيخ نفسه وفي شهادة المصنع': 'الدرجة التي يحددها مخطط المشروع أو مهندسه', // rebarGrade
  'مقاس السيخ الاسمي كما في شهادة المصنع': 'مقاس السيخ الاسمي الذي تحتاجه', // rebarDiameter
  'نعم إذا توفرت شهادة المصنع بتحليل المعدن وخواصه': 'نعم إن كنت تطلب معه شهادة المصنع بتحليل المعدن وخواصه', // millCertificate
  'الدرجة كما هي مكتوبة في شهادة المصنع أو الفاتورة': 'الدرجة التي تحتاجها كما تسمّيها مواصفة المشروع', // gradeText
  'القياس الاسمي المكتوب على المنتج، مثل 25': 'القياس الاسمي الذي تحتاجه بالمليمتر، مثل 25', // diameterMm
  'سُمك القطعة بالمليمتر كما في بيانات المصنع، مثل 12': 'سُمك القطعة الذي تحتاجه بالمليمتر، مثل 12', // thicknessMm
  'المادة التي يقوم عليها المنتج، مكتوبة على العبوة': 'المادة التي يقوم عليها المنتج الذي تطلبه', // baseType
  'مكتوب على العبوة باللتر، مثل 18': 'العبوة التي تريدها باللتر، مثل 18', // packageVolumeL
  'المساحة التي يغطيها بطبقة واحدة، من بيانات العبوة': 'أقل مساحة تقبل أن يغطيها بطبقة واحدة', // coveragePerUnit
  'مكتوبة على الكرتون أو الصندوق، مثل 1.44': 'المساحة التي تريدها في العبوة الواحدة، مثل 1.44', // areaPerBox
  'المدة التي يصمد فيها أمام الحريق، كما في شهادة الاختبار': 'أقل مدة تقبل أن يصمد فيها أمام الحريق', // fireRating
  'الوقود أو الكهرباء التي يعمل بها، كما في بيانات الصانع': 'الوقود أو الكهرباء التي تريد أن يعمل بها', // powerSource
  'سُمك جدار الماسورة بالمليمتر، من بيانات المصنع، مثل 3.2': 'سُمك جدار الماسورة الذي تحتاجه بالمليمتر، مثل 3.2', // thicknessMm
  'الأنظمة التي تناسبها المواسير بحسب بيانات المصنع': 'الأنظمة التي ستُمدّ لها المواسير', // application
  'الأماكن التي تصلح لها القطعة بحسب بيانات المنتج': 'الأماكن التي ستستعمل فيها القطعة', // application
  'الأماكن التي يصلح لها العزل بحسب بيانات المنتج': 'الأماكن التي ستستعمل فيها العزل', // application
  'مكتوبة بالواط على القطعة أو العبوة': 'ما تحتاجه بالواط للقطعة الواحدة', // powerWatt
  'الرقم المكتوب على الجهاز بوحدة BTU، مثل 18000': 'ما تحتاجه بوحدة BTU بحسب مساحة المكان، مثل 18000', // capacityBtu
  'مكتوبة على لوحة المولد بالكيلوفولت أمبير، مثل 100': 'ما تحتاجه من المولد بالكيلوفولت أمبير، مثل 100', // powerKva
  'الوقود الذي يشغّل محرك المولد، كما في لوحة بياناته': 'الوقود الذي تريد أن يعمل به محرك المولد', // powerSource
  'وزن المعدة جاهزة للعمل بالطن، كما في كتالوجها، مثل 20': 'وزن المعدة الذي تحتاجه جاهزة للعمل بالطن، مثل 20', // operatingWeightTon
  'حجم البكت بالمتر المكعب كما في الكتالوج، مثل 1.2': 'حجم البكت الذي تحتاجه بالمتر المكعب، مثل 1.2', // bucketCapacityM3
  'أقصى عمق يصل إليه الحفار، من كتالوجه، مثل 6.5': 'العمق الذي تحتاج أن يصل إليه الحفار، مثل 6.5', // digDepthM
  'أقصى وزن يحمله أو يرفعه بالطن، كما في لوحة بياناته': 'أثقل وزن تحتاج أن يحمله أو يرفعه بالطن', // capacityTons
  'ارتفاع الرفع أو مدى الذراع بالمتر، كما في كتالوج المعدة': 'ارتفاع الرفع أو مدى الذراع الذي تحتاجه بالمتر', // reachMeters
  'من محور البرج إلى طرف الذراع، كما في الكتالوج، مثل 50': 'ما تحتاجه من محور البرج إلى طرف الذراع، مثل 50', // jibLengthM
  'بالمتر والذراع ممتد بالكامل، كما في كتالوج المضخة، مثل 36': 'ما تحتاجه بالمتر والذراع ممتد بالكامل، مثل 36', // boomLengthM
  'أعلى ارتفاع للسقالة بحسب بيانات المصنع بالمتر، مثل 12': 'الارتفاع الذي تحتاج أن تبلغه السقالة بالمتر، مثل 12', // maxHeightM
  'ما تعمل به الأداة، كما في لوحتها أو كتالوجها': 'ما تريد أن تعمل به الأداة', // hammerDrive
  'موديل المعدة كما في لوحتها أو كتالوجها، مثل PC200': 'موديل معدتك كما تجده على لوحتها، مثل PC200', // fitsModel
  'المكتوب على الإطار أو الجنط، مثل 17.5R25 أو 315/80R22.5': 'المكتوب على إطارك الحالي، مثل 17.5R25 أو 315/80R22.5', // tyreSize
  'الدرجة المكتوبة في مواصفة الخلطة أو شهادة المصنع': 'الدرجة التي تحددها مواصفة الخلطة في مشروعك', // bitumenGrade
  'حجم الخزان من الداخل كما في بيانات المصنع': 'حجم الخزان الذي تحتاجه من الداخل باللتر', // tankCapacityL
  'الشركة المكتوب اسمها على موتور الفتح والإغلاق': 'الشركة التي تريد موتور الفتح والإغلاق من صنعها', // motorBrand
  'مكتوب على اللفة بالسنتيمتر، مثل 53': 'العرض الذي تريده بالسنتيمتر، مثل 53', // rollWidthCm
  'مكتوبة على اللفة، مثل 5.3': 'ما تريده في اللفة الواحدة بالمتر المربع، مثل 5.3', // areaPerRoll
  'أقصى عدد ركاب مكتوب في لوحة المصعد، مثل 8': 'عدد الركاب الذي تحتاج أن يتسع له المصعد، مثل 8', // personCapacity
  'سرعة المصعد في بيانات المصنع، مثل 1': 'سرعة المصعد التي تحتاجها بالمتر في الثانية، مثل 1', // speedMps
  'الجهة التي اعتمدت المنتج، وتجدها على الشهادة أو العلبة': 'الجهة التي تطلب أن يكون المنتج معتمدًا منها', // approvalBody
  'أعمق وتد تنفّذه المعدة بالمتر كما في كتالوجها، مثل 40': 'أعمق وتد تحتاج أن تنفّذه المعدة بالمتر، مثل 40', // maxPileDepthM
  'أقصى عرض تفرشه المعدة بالمتر كما في كتالوجها، مثل 9': 'العرض الذي تحتاج أن تفرشه المعدة بالمتر، مثل 9', // pavingWidthM
  'المكتوب على علبة الإلكترود أو لفة السلك، مثل 3.2 أو 1.2': 'قطر الإلكترود أو السلك الذي تحتاجه، مثل 3.2 أو 1.2', // diameterMm
  'مكتوبة على العلبة أو الأسطوانة، مثل E7018': 'الرتبة التي تحتاجها، مثل E7018', // gradeText
  'المكتوب على القرص أو اللقمة أو الريشة بالمليمتر، مثل 115': 'المقاس الذي تأخذه أداتك بالمليمتر، مثل 115', // diameterMm
  'المطبوعة على القرص أو الريشة بالمليمتر، مثل 1.6': 'سُمك القرص أو الريشة الذي تحتاجه بالمليمتر، مثل 1.6', // thicknessMm
  'المطبوعة على بطاقة القطعة أو في دليل المنتج': 'التي تطلب أن تكون القطعة مصنوعة بحسبها', // safetyStandard
  'دقة صورة الكاميرا بالميجابكسل، تظهر على علبتها': 'دقة الصورة التي تحتاجها بالميجابكسل', // cameraResolution
  'وزن المتر المكعب من المادة في بيانات المنتج، مثل 30': 'وزن المتر المكعب من المادة الذي تحتاجه، مثل 30', // density
  'أعمق حفرية يغطيها النظام بالمتر بحسب المصنع، مثل 6': 'أعمق حفرية تحتاج أن يغطيها النظام بالمتر، مثل 6', // maxDepthM
  'رقم بين 0 و1 من بيانات المنتج، والأعلى يمتص صوتًا أكثر': 'أقل رقم تقبله بين 0 و1، والأعلى يمتص صوتًا أكثر', // nrcRating
  'من بيانات المنتج، وكلما قلّ الرقم زاد العزل، مثل 0.035': 'أعلى رقم تقبله، وكلما قلّ الرقم زاد العزل، مثل 0.035', // thermalConductivity
  'سُمك الطبقة المنفَّذة بالمليمتر، من بيانات المنتج، مثل 4': 'سُمك الطبقة الذي تحتاجه بالمليمتر، مثل 4', // thicknessMm
  'الرقم بعد PN على الماسورة، وهو ضغطها الاسمي بالبار': 'الضغط الاسمي الذي تحتاجه بالبار، وهو الرقم بعد PN', // pressureRating
  'رمز IP على القطعة، يبيّن حمايتها من الغبار والماء': 'رمز IP الذي تحتاجه، ويبيّن الحماية من الغبار والماء', // ipRating
};

/// EVERYTHING the form asks of a type under an offer, in the order the catalogue declares it (§5.2). The catalogue's declarations are the SUPERSET (the server keeps its
/// per-group composition, and a reader that labels a stored answer reads it too); this is the narrower thing a person is asked, worded for the mode: a hire is not asked its
/// warranty, a wish is not asked its serial number, only a machine is asked its operator. Every question of it is one of [fieldsFor]'s, by key, and in its order. What the
/// form draws, checks and sends goes through here and nowhere else. [held] is the questions of [kNeverAskedOfType] that THIS row is still asked (an old part whose number could not fold into the model, C3): asked as the catalogue
/// declares them, in every door that takes the argument (the draw, the checks, what is sent), and none otherwise.
/// The chips a type is never offered under a question, and the words it then says, are [kRetiredChipsOfType]'s: a stored answer to one of them is still valid.
List<SpecField> askedFor(ListingTypeSpec spec, ListingOfferType offer, {DateTime? now, Set<String> held = const <String>{}}) {
  final ListingMode mode = listingModeOf(offer);
  final bool engine = typeHasEngine(spec);
  final int maxYear = listingMaxManufactureYear(now);
  final List<SpecField> asked = <SpecField>[];

  void add(SpecField? field) {
    if (field == null) return;
    if (!held.contains(field.key) && _neverAskedOfType(spec.key, field.key, mode)) return;
    // The chips the type is never offered under this question, and the words it then says ([kRetiredChipsOfType], goods catalogue C5a): read here, once, so every source of the question (the machine block, a power tool's and a water pump's own) goes through it.
    final SpecField typed = _retiredOfType(spec.key, field);
    // A wish is not told where to read what it does not have yet ([kWishHintOf], goods D2).
    final String? wishWords = mode.isWanted ? kWishHintOf[typed.hint] : null;
    final SpecField f = wishWords == null ? typed : _worded(typed, hint: wishWords);
    // «سنة الصنع» goes up to next year in every mode; a wish says «(من)» and asks it of nobody.
    asked.add(f.key == 'manufactureYear' ? _worded(f, max: maxYear, label: mode.isWanted ? kWantedYearLabel : null, hint: mode.isWanted ? kWantedYearHint : null, required: mode.isWanted ? false : null) : f);
  }

  for (final SpecField f in spec.fields) {
    add(_ownFor(spec, mode, f));
  }
  for (final SpecField f in kCommonFields) {
    add(_commonFor(mode, f));
  }
  if (spec.group.family == ListingFamily.equipment) {
    for (final SpecField f in kMachineFields) {
      if (kEngineQuestionKeys.contains(f.key) && !engine) continue;
      if (!mode.isWanted || f.key == 'manufactureYear') add(_machineFor(mode, f));
    }
  } else if (mode == ListingMode.sale || mode == ListingMode.wantedBuy) {
    // What the quantity is made of: step 3 asks it after the unit. A hire has no unit. A type that asks «عدد الأكياس في الطبلية» is not asked «عدد القطع» under the same pallet (the four bag types):
    // it is the one question twice, and an old answer to the second opens as the first ([_foldPiecesIntoPalletCount]).
    final bool countsPallets = _countsPallets(spec);
    for (final SpecField f in kUnitFields) {
      if (f.key == _piecesPerUnitKey && countsPallets) continue;
      add(mode.isWanted && f.required ? _worded(f, required: false) : f);
    }
  }
  if (!mode.isWanted) {
    for (final SpecField f in kSupplyFields) {
      add(_supplyFor(mode, f));
    }
  }
  if (mode == ListingMode.rent) {
    for (final SpecField f in kRentFields) {
      add(_machineOnlyRentKeys.contains(f.key) && !engine ? null : f);
    }
  }
  if (mode.isWanted) {
    for (final SpecField f in kWantedFields) {
      add(_wantedFor(mode, engine, f));
    }
  }
  return asked;
}

/// A question of the type's own, as [mode] asks it: «التركيب والفك» only of a hire (`offers`); a hire has no unit, so none of the questions bound to it; a hire of a scaffold
/// asks «التركيب والفك» and not the old yes or no that asked the same; a wish asks none of the three it never asks, and every other question of it is optional
/// (nothing it asks is required of the person who only wants something), «حدد الصنف» of an «أخرى» type excepted: a moderator must know what it is.
SpecField? _ownFor(ListingTypeSpec spec, ListingMode mode, SpecField f) {
  final List<String>? offers = f.offers;
  if (offers != null && !offers.contains(mode.name)) return null;
  if (mode.isTimed && kUnitBoundKeys.contains(f.key)) return null;
  if (mode == ListingMode.rent && f.key == 'installationIncluded' && spec.fields.any((SpecField o) => o.key == 'installDismantle')) return null;
  if (mode.isWanted) {
    if (_wantedNeverAsks.contains(f.key)) return null;
    return f.required && f.key != 'otherKind' ? _worded(f, required: false) : f;
  }
  return f;
}

/// «الحالة», «بلد المنشأ», «صفة المعلن», «طريقة السداد»: a sale asks them as declared, but never offers «أي حالة»; a hire is not offered «سكراب» or «فائض مشروع» either;
/// a wish asks «الحالة المقبولة» and says «أي حالة» last, and requires none of them; a wish to rent is not offered «سكراب» or «فائض مشروع» either. Two of the four carry a hint of a mode's own (B8d fix): «الحالة» of a hire
/// ([kRentConditionHint]; the catalogue's is the sale's and explains «فائض مشروع», which a hire is not offered), «الحالة المقبولة» of a wish ([kWantedConditionHint]) and «صفة المعلن» of a wish ([kWantedSellerKindHint]).
SpecField _commonFor(ListingMode mode, SpecField f) {
  if (f.key == 'condition') {
    switch (mode) {
      case ListingMode.sale:
        return _worded(f, retired: <String>[...f.retired, 'أي حالة']);
      case ListingMode.rent:
        return _worded(f, retired: <String>[...f.retired, 'سكراب', 'فائض مشروع', 'أي حالة'], hint: kRentConditionHint);
      case ListingMode.wantedBuy:
        return _worded(f, label: kWantedConditionLabel, required: false, hint: kWantedConditionHint);
      case ListingMode.wantedRent:
        // No hire offers «سكراب» or «فائض مشروع», so a wish to rent that accepted one could never be matched.
        return _worded(f, label: kWantedConditionLabel, required: false, retired: <String>[...f.retired, 'سكراب', 'فائض مشروع'], hint: kWantedConditionHint);
    }
  }
  if (f.key == 'sellerKind' && mode.isWanted) return _worded(f, required: false, hint: kWantedSellerKindHint);
  return mode.isWanted && f.required ? _worded(f, required: false) : f;
}

/// The machine block as [mode] asks it (a wish asks only the year of it): «حالة الصيانة» of a sale and of a hire no longer offers «تحتاج صيانة», which «الحالة» above it already says («مستعمل - يحتاج صيانة», offered in both modes); a stored answer stays valid, shown and sent back
/// (goods catalogue C2). Every other question of the block is asked as the catalogue declares it.
SpecField _machineFor(ListingMode mode, SpecField f) {
  if (f.key != 'maintenanceStatus') return f;
  switch (mode) {
    case ListingMode.sale:
    case ListingMode.rent:
      return _worded(f, retired: <String>[...f.retired, 'تحتاج صيانة']);
    case ListingMode.wantedBuy:
    case ListingMode.wantedRent:
      return f;
  }
}

/// The supply block as [mode] asks it (a wish asks none): a sale asks all of it, a hire only «التوفر» (two answers and the «أخرى» chip) and «نطاق الخدمة», its name for where
/// the machine goes. Never the lead time, the unloading, the warranty or «السعر شامل التوصيل» of it (S22). «التوفر» offers «كمية محدودة» in neither: step 3's quantity says how much there is, so a sale retires the chip as a hire already does (goods catalogue C2).
SpecField? _supplyFor(ListingMode mode, SpecField f) {
  if (mode != ListingMode.rent) return f.key == 'availability' ? _worded(f, retired: <String>[...f.retired, 'كمية محدودة']) : f;
  switch (f.key) {
    case 'availability':
      return _worded(f, retired: <String>[...f.retired, 'دفعة قادمة', 'كمية محدودة'], hint: kRentAvailabilityHint);
    case 'deliveryScope':
      return _worded(f, label: kRentServiceScopeLabel, hint: kRentServiceScopeHint);
    default:
      return null;
  }
}

/// The wanted block as a wish asks it: «نطاق الطلب» of a buy is «توريد فقط» or «توريد وتركيب»; of a hire (a machine only) it is «المشغّل» and optional; «المدة المطلوبة» is a
/// hire's alone; the site is «مطلوب التوصيل للموقع» of a buy and «مطلوب نقلها للموقع» of a hire.
SpecField? _wantedFor(ListingMode mode, bool engine, SpecField f) {
  switch (f.key) {
    case 'requestScope':
      if (mode == ListingMode.wantedBuy) return _worded(f, retired: <String>[...f.retired, 'تأجير بدون مشغل', 'تأجير مع مشغل']);
      return engine ? _worded(f, label: kWantedOperatorLabel, required: false, retired: <String>[...f.retired, 'توريد فقط', 'توريد وتركيب'], hint: kWantedOperatorHint) : null;
    case 'neededDuration':
      return mode == ListingMode.wantedRent ? f : null;
    case 'deliveryToSite':
      return mode == ListingMode.wantedRent ? _worded(f, label: kWantedBringLabel, hint: kWantedBringHint) : f;
    default:
      return f;
  }
}

/// The keys step 3 asks INSTEAD OF step 2 for this type and offer, shown or not: the unit-bound questions the type declares (a sale and a wish to buy have
/// a unit; a rent has none, so its questions stay where they were), and the price terms of the mode.
Set<String> stepThreeKeys(ListingTypeSpec spec, ListingOfferType offer) {
  final ListingMode mode = listingModeOf(offer);
  return <String>{
    if (!mode.isTimed)
      for (final String k in kUnitBoundKeys)
        if (_declared(spec, offer, k) != null) k,
    for (final String k in _termKeys(mode))
      if (_declared(spec, offer, k) != null) k,
  };
}

/// What step 2 asks: [askedFor] this type and offer (and the [held] questions of this row), less what moved to step 3 and less the two minimums (§5.3).
List<SpecField> askedInStepTwo(ListingTypeSpec spec, ListingOfferType offer, {Set<String> held = const <String>{}}) {
  final Set<String> moved = stepThreeKeys(spec, offer);
  return <SpecField>[
    for (final SpecField f in askedFor(spec, offer, held: held))
      if (!moved.contains(f.key) && !kRetiredMinimumKeys.contains(f.key)) f,
  ];
}

/// The cement's choice of packaging asked for a ton (§5.3): bulk, jumbo bag or bag. A bag or a pallet is «كيس» and is not asked.
const List<String> kCementTonPackaging = <String>['سائب (بلك)', 'جامبو باج', 'كيس'];

/// The questions step 3 asks right after the unit, worded with it. Only a sale and a wish to buy have a unit; others ask none.
List<SpecField> unitBoundFieldsFor(ListingTypeSpec spec, ListingOfferType offer, String unit) {
  final ListingMode mode = listingModeOf(offer);
  if (mode.isTimed || unit.isEmpty) return const <SpecField>[];
  final List<SpecField> shown = <SpecField>[];
  for (final SpecField f in askedFor(spec, offer)) {
    for (final _UnitBound b in _unitBound) {
      if (b.key != f.key || !b.units.contains(unit)) continue;
      // A pallet's bag weight is asked of the four bag types only: a pallet of tiles, doors or tools has no bag to weigh.
      if (b.key == 'packageWeight' && unit == _palletUnit && !_countsPallets(spec)) continue;
      // Packaging is required of a sale, as the catalogue says, and asked of a ton only; a wish asks it optionally.
      shown.add(b.key == 'packaging'
          ? _worded(f, label: b.label(unit), options: kCementTonPackaging, required: mode == ListingMode.sale)
          : _worded(f, label: b.label(unit), required: f.required && mode == ListingMode.sale));
    }
  }
  return shown;
}

/// The questions under the price (§3.3), in the order they are drawn, worded as the plan words them. «السعر شامل التوصيل» only once the seller has said
/// they deliver, and a hire's «السعر شامل النقل إلى الموقع» not when its «نطاق الخدمة» is «بدون توصيل» ([deliveryIsNone]); either comes back when the scope changes.
List<SpecField> priceTermFieldsFor(ListingTypeSpec spec, ListingOfferType offer, Map<String, dynamic> specs) {
  final ListingMode mode = listingModeOf(offer);
  final List<SpecField> shown = <SpecField>[];
  for (final String key in _termKeys(mode)) {
    final SpecField? f = _declared(spec, offer, key);
    if (f == null) continue;
    if (key == 'deliveryIncluded' && !deliveryIsOffered(specs)) continue;
    if (key == 'transportIncluded' && deliveryIsNone(specs)) continue;
    shown.add(key == 'transportIncluded' ? _worded(f, label: 'السعر شامل النقل إلى الموقع') : f);
  }
  return shown;
}

/// What is sent of the seller's answers: the answers to the questions step 2 asked, and those of step 3 that are SHOWN. A question hidden by what was
/// picked (a pallet's count under a ton, «شامل التوصيل» when there is no delivery) is never sent whatever was typed in it before, and neither is one the mode never
/// asks (a hire's warranty, a wish's serial number: §5.2), whatever a draft or an edit held for it: what is sent is what [askedFor] asks, and nothing else. Cement is sold in a bag or a pallet is packaged «كيس», not asked.
Map<String, dynamic> specsToSend(ListingTypeSpec spec, ListingOfferType offer, String unit, Map<String, dynamic> specs, {Set<String> held = const <String>{}}) {
  final Set<String> shownHere = <String>{
    for (final SpecField f in unitBoundFieldsFor(spec, offer, unit)) f.key,
    for (final SpecField f in priceTermFieldsFor(spec, offer, specs)) f.key,
  };
  final Set<String> hidden = stepThreeKeys(spec, offer).difference(shownHere);
  // Only what the mode asks: an answer to a question another mode asks (a hire's operator in a draft that became a sale) or that nobody asks is not sent.
  final Set<String> asked = <String>{for (final SpecField f in askedFor(spec, offer, held: held)) f.key};
  final Map<String, dynamic> sent = <String, dynamic>{
    for (final MapEntry<String, dynamic> e in specs.entries)
      if (asked.contains(e.key) && !hidden.contains(e.key) && e.value != null) e.key: e.value,
  };
  if (spec.key == 'cement' && !listingModeOf(offer).isTimed && (unit == 'كيس' || unit == 'طبلية')) sent['packaging'] = 'كيس';
  return sent;
}

// ---------------------------------------------------------------- step 4: where it is (§3.4)

/// A label and the line under it, as step 4 and step 5 draw their fields (§3.4, §3.5). A null [hint] draws the label alone.
typedef ListingFieldWords = ({String label, String? hint});

/// The words of step 4's one field by mode (§3.4): where the goods are, where the machine is, where a wish wants it. With no offer picked yet the sale's, as the title of step 3
/// does. Nothing about contact is asked here (F32), so the step is called «الموقع» and not «الموقع والتواصل».
ListingFieldWords listingPlaceWords(ListingMode? mode) {
  switch (mode) {
    case null:
    case ListingMode.sale:
      return (label: 'موقع البضاعة', hint: 'المنطقة ثم المدينة ثم الحي حيث توجد البضاعة');
    case ListingMode.rent:
      return (label: 'موقع المعدة', hint: 'المنطقة ثم المدينة ثم الحي حيث توجد، أو حيث تبدأ خدمتك');
    case ListingMode.wantedBuy:
    case ListingMode.wantedRent:
      return (label: 'أين تحتاجه؟', hint: 'المنطقة ثم المدينة ثم الحي حيث تريد التسليم');
  }
}

// ---------------------------------------------------------------- step 5: title and photographs (§3.5)

/// The line under the title's label, the same in every mode.
const String kListingTitleHint = 'سطر واحد يظهر على البطاقة';

/// The label over the title box (§3.5): a sale and a hire put something on offer, a wish asks for it, so it is «عنوان الطلب».
String listingTitleLabel(ListingMode? mode) => mode != null && mode.isWanted ? 'عنوان الطلب' : 'عنوان العرض';

/// The sentence under the title box when it is shorter than [min] characters (§3.5): a sale and a hire put something on offer («للعرض»), a wish asks for it («للطلب»), as the label over the box does.
String listingTitleTooShort(ListingMode? mode, int min) => 'اكتب عنوانًا واضحًا ${mode != null && mode.isWanted ? 'للطلب' : 'للعرض'} — $min أحرف على الأقل';

/// The sentences under a box whose text is longer than the server takes, in CODE POINTS (IN-2). The three short boxes (the title, «الماركة», «الموديل») draw no counter, and these sentences only
/// fire for a draft saved by an older build, where a letter typed with its fatha or shadda counted as one letter and is two code points: so a seller who sees 45 letters is told why they are
/// too many, «مع التشكيل». The description draws a counter that reads code points, so its sentence does not say it. [max] is the number of the box, so a sentence and its limit cannot part.
String listingTitleTooLong(int max) => 'العنوان أطول من $max حرفًا مع التشكيل';
String listingBrandTooLong(int max) => 'الماركة أطول من $max حرفًا مع التشكيل';
String listingModelTooLong(int max) => 'الموديل أطول من $max حرفًا مع التشكيل';
String listingDescriptionTooLong(int max) => 'الوصف أطول من $max حرف';

/// The title of the page (§3.5): a sale and a hire are «أضف عرضًا للسوق» (new) and «تعديل العرض» (an edit), a wish «أضف طلبًا للسوق» and «تعديل الطلب». [wanted] is whether the seller has chosen
/// «مطلوب» in step 1, or null while no choice is made (a new form, or an edit whose family or group was just changed, which clears the choice). It follows the choice when the seller changes it. With
/// no choice, a NEW form says «أضف عرضًا للسوق» and an EDIT keeps the mode it opened with ([openedWanted]: an edit opened over a wish stays «تعديل الطلب» until the seller picks «للبيع» or
/// «للإيجار», and an edit opened over a sale or a hire stays «تعديل العرض» until «مطلوب» is picked), so a request is never called an offer for the moment between two taps.
String listingPageTitle({required bool editing, required bool? wanted, bool openedWanted = false}) {
  final bool wish = wanted ?? (editing && openedWanted);
  return editing ? (wish ? 'تعديل الطلب' : 'تعديل العرض') : (wish ? 'أضف طلبًا للسوق' : 'أضف عرضًا للسوق');
}

/// The example a title box shows (§3.5), without the «مثال: » the form puts before it. A sale is shown the example of its family: building materials, a machine, a tool or a part, and
/// of a type with an engine ([typeHasEngine]) the machine's, which is how a generator of the electrical group is sold. The «أخرى» family, which names no kind of thing, is shown the
/// example of a tool: one item with its condition, not a quantity of material. A hire is shown the bobcat's, a machine by the hour with its operator, unless [type] is one that has
/// no engine (scaffolding, formwork, a cabin, a tool): that is hired by the month, with nobody driving it. A wish says what it wants: to buy, a machine of the equipment family or
/// a quantity of material; to hire, a crane. With no offer picked yet the sale's, and with no [type] yet a hire's is the machine's.
String listingTitleExample(ListingFamily family, ListingMode? mode, {ListingTypeSpec? type}) {
  final bool engine = type != null && typeHasEngine(type);
  switch (mode) {
    case ListingMode.rent:
      return type != null && !engine ? 'سقالات معدنية للإيجار شهريًا' : 'بوبكات للإيجار بالساعة مع مشغّل';
    case ListingMode.wantedBuy:
      return family == ListingFamily.equipment ? 'مطلوب بوكلين 20 طن موديل 2015 أو أحدث' : 'مطلوب 50 طن حديد تسليح 16 مم';
    case ListingMode.wantedRent:
      return 'مطلوب كرين 50 طن للإيجار شهرًا';
    case null:
    case ListingMode.sale:
      if (engine) return 'بوكلين كاتربيلر 320D موديل 2018';
      switch (family) {
        case ListingFamily.materials:
          return 'أسمنت مقاوم للأملاح — 200 كيس، توصيل للرياض';
        case ListingFamily.equipment:
          return 'بوكلين كاتربيلر 320D موديل 2018';
        case ListingFamily.tools:
        case ListingFamily.spareParts:
        case ListingFamily.other:
          return 'مطرقة هيلتي TE 70 بحالة ممتازة';
      }
  }
}

/// The line under «الوصف» (§3.5): that the box is optional, and what to write, for what is being offered, what is being hired out and what is wanted. The old line promised the BUYER a
/// reason to write, which a hire and a wish have none to say. The box has no star and the send never refuses it empty, so every mode says «اختياري». A wish to rent has no quantity
/// and no delivery day: it says how long it is hired for and when it starts.
String listingDescriptionHint(ListingMode? mode) {
  switch (mode) {
    case null:
    case ListingMode.sale:
      return 'اختياري — اشرح حالة المعروض ومصدره وما يميّزه';
    case ListingMode.rent:
      return 'اختياري — اذكر حالة المعدة وشروط التأجير وما يشمله السعر';
    case ListingMode.wantedBuy:
      return 'اختياري — اشرح ما تحتاجه بالتفصيل: المواصفات والكمية وموعد التسليم';
    case ListingMode.wantedRent:
      return 'اختياري — اشرح ما تحتاجه بالتفصيل: المواصفات ومدة الاستئجار وموعد البدء';
  }
}

/// «الماركة» (§3.5): who looks for it, by mode. A wish says it in its label, «(اختياري)», and has no line under it.
ListingFieldWords listingBrandWords(ListingMode? mode) {
  switch (mode) {
    case null:
    case ListingMode.sale:
      return (label: 'الماركة', hint: 'اختياري — المشترون يبحثون بها');
    case ListingMode.rent:
      return (label: 'الماركة', hint: 'اختياري — المستأجرون يبحثون بها');
    case ListingMode.wantedBuy:
    case ListingMode.wantedRent:
      return (label: 'الماركة المطلوبة (اختياري)', hint: null);
  }
}

/// «الموديل» as every type but a spare part labels it, and «الموديل أو رقم القطعة» as a spare part does (goods catalogue C3): a part is looked for by the number written on it as much as by a model, and the box
/// that holds a model holds that number too (the board's text search and the page read it, and a part's own question «رقم القطعة» is no longer asked: [kNeverAskedOfType]).
const String kModelLabel = 'الموديل';
const String kModelOrPartNumberLabel = 'الموديل أو رقم القطعة';

/// Whether the model box of [spec] is where its PART NUMBER is written too: every type of the spare-parts family, the two «أخرى» ones of it included (`otherSpareParts`, `otherMiscSpareParts`), so a type that
/// holds a part and a type that holds «something else of the family» ask the same box in the same words. The three other families of the catalogue that are asked a model keep «الموديل».
bool listingModelTakesPartNumber(ListingTypeSpec spec) => spec.group.family == ListingFamily.spareParts;

/// The label «الموديل» wears over [spec] where it is NOT in the form: the page of a good and its review page say «الموديل أو رقم القطعة» of a spare part and «الموديل» of everything else (and of a type this build does not know).
String listingModelRowLabel(ListingTypeSpec? spec) => spec != null && listingModelTakesPartNumber(spec) ? kModelOrPartNumberLabel : kModelLabel;

/// «الموديل» (§3.5), worded as [listingBrandWords] is, and for a spare part «الموديل أو رقم القطعة» ([listingModelTakesPartNumber]): the line under it keeps «اختياري» (step 5 draws no star) and says where the number is
/// written; a wish says «(اختياري)» in the label and has no line. [spec] is null before a type is picked, and then the box is the plain one.
ListingFieldWords listingModelWords(ListingMode? mode, ListingTypeSpec? spec) {
  final bool part = spec != null && listingModelTakesPartNumber(spec);
  switch (mode) {
    case null:
    case ListingMode.sale:
    case ListingMode.rent:
      return (label: listingModelRowLabel(spec), hint: part ? 'اختياري — مكتوب على القطعة أو علبتها' : 'اختياري');
    case ListingMode.wantedBuy:
    case ListingMode.wantedRent:
      return (label: part ? '$kModelOrPartNumberLabel (اختياري)' : 'الموديل المطلوب (اختياري)', hint: null);
  }
}

/// The most CODE POINTS a listing's model holds, and the one number every door that bounds it reads: the box of step 5 stops typing and pasting at it ([CodePointLimit] over it), the fold of an old part's number into the box
/// takes no number longer than it ([_foldPartNumberOnOpen]), and the server refuses more (`model` `maxLength: 40` of `DRAFT_BODY`, listing-routes.ts, which Ajv counts in code points; the column's `CHECK (length(model) <= 40)`,
/// 0090_listings.sql, counts characters, which are code points). Not UTF-16 units (`String.length`: an emoji is two) and not what a reader sees as one letter (a text field's own `maxLength`: a letter with its marks is one).
const int kListingModelMaxLength = 40;

/// The groups of building materials that have models: what is wired, plumbed or installed in a building is bought by model, and sand and cement are not (F32). The rest of the
/// materials family is never asked «الموديل».
const Set<ListingGroup> kModelAskedMaterialGroups = <ListingGroup>{ListingGroup.electrical, ListingGroup.sanitary, ListingGroup.buildingSystems};

/// Whether the type is asked «الموديل» (§3.5): the equipment, tools and spare parts families, and the electrical, sanitary and building-systems groups of the materials. Not the rest of
/// the materials, and not the «أخرى» family, which is none of the kinds the plan names. It does not depend on the mode: a wish is asked it as «الموديل المطلوب (اختياري)».
bool listingAsksModel(ListingTypeSpec spec) {
  switch (spec.group.family) {
    case ListingFamily.equipment:
    case ListingFamily.tools:
    case ListingFamily.spareParts:
      return true;
    case ListingFamily.materials:
      return kModelAskedMaterialGroups.contains(spec.group);
    case ListingFamily.other:
      return false;
  }
}

/// Whether the form draws «الموديل» for [spec]: when the type asks it, and also when the good the form was opened over (an edit, a restored draft) already holds a model under this
/// very type. That model was published, or typed, when the form asked it; hiding the box would send it blank and lose it where the seller cannot see (B5 did the same for a hire's
/// «مشمول»: an answer the form no longer asks is shown, so the seller may change it, rather than dropped). [held] is that «already holds».
bool listingShowsModel(ListingTypeSpec spec, {required bool held}) => listingAsksModel(spec) || held;

/// The model that is sent: what the box holds when the form draws the box, and nothing when it does not (a type that does not ask it, whatever was typed before the type changed).
String listingModelSent(ListingTypeSpec spec, String typed, {required bool held}) => listingShowsModel(spec, held: held) ? typed.trim() : '';

/// Whether step 5 REQUIRES the photographs (§3.5): a sale and a hire, never a wish: «مطلوب» describes what is looked for, and carries none (b5).
bool listingAsksPhotos(ListingMode? mode) => mode == null || !mode.isWanted;

/// Whether step 5 draws the photographs, and the send carries them: when the form asks them, and also for an edit of an old wish that already holds some. The server accepts photographs
/// on a wish and an older row can hold them; hiding the section would send the wish back with none, and the seller would never see them go (a new wish, and a wish with no photographs,
/// still has no section). Optional there: [listingAsksPhotos] says whether one is needed. [held] is that «the wish this edit opened over holds photographs».
bool listingShowsPhotos(ListingMode? mode, {required bool held}) => listingAsksPhotos(mode) || held;

/// The line under «صور المعروض» (§3.5), with the least and the most the catalogue says.
String listingPhotosHint() => '${kMinListingImages == 1 ? 'صورة واحدة' : '$kMinListingImages صور'} على الأقل وحتى $kMaxListingImages، صور واضحة تسرّع اعتماد العرض';

/// The label and line over the photographs: a sale and a hire say «صور المعروض» and ask at least one; a wish that holds some says «صور الطلب» and that they are optional (the house's
/// own «اختياري — وحتى N» of the request form).
ListingFieldWords listingPhotosWords(ListingMode? mode) => mode != null && mode.isWanted
    ? (label: 'صور الطلب', hint: 'اختياري — وحتى $kMaxListingImages صور')
    : (label: 'صور المعروض', hint: listingPhotosHint());

/// The example a «الموديل» box shows (§3.5), without the «مثال: » the form puts before it: what a model looks like on this kind of thing. A machine's is a name and a letter, a power tool's
/// a code, a spare part's a number as it is written on one (it holds the part number too, [listingModelTakesPartNumber]), and what is wired, plumbed or installed in a building has its number on the plate of the device. Null for a type that is not asked a model
/// ([listingAsksModel]): the box a good already holds a model under is then drawn with no example. A WISH [mode] for what is installed has no example either (goods D2): the plate of the device is
/// on a device the person does not have yet, and its label already says «الموديل المطلوب (اختياري)».
String? listingModelExample(ListingTypeSpec spec, {ListingMode? mode}) {
  switch (spec.group.family) {
    case ListingFamily.equipment:
      return '320D';
    case ListingFamily.tools:
      return 'TE 70';
    case ListingFamily.spareParts:
      return 'P550777';
    case ListingFamily.materials:
      return kModelAskedMaterialGroups.contains(spec.group) && !(mode?.isWanted ?? false) ? 'الرقم المكتوب على لوحة الجهاز' : null;
    case ListingFamily.other:
      return null;
  }
}

/// The title of step 5 (§3.5): «العنوان والصور» where the step draws the photographs, «العنوان والوصف» where it does not (a wish has none). [photos] is [listingShowsPhotos].
String listingStepFiveTitle({required bool photos}) => photos ? 'العنوان والصور' : 'العنوان والوصف';

// ---------------------------------------------------------------- days

/// The three questions of the catalogue that are a DAY (goods plan §3.2, F40): asked with a date picker and stored as `YYYY-MM-DD` in western digits. They are text questions of
/// the catalogue and the server keeps them so: an old row's free text is still a good answer, shown as written until the seller picks a day.
const Set<String> kListingDateKeys = <String>{'batchDate', 'inspectionValidTo', 'neededByDate'};

/// The days the picker of a date question offers, counted from [today] (a calendar day at midnight UTC, Riyadh's): the batch is as old as 15 years and not in the future, the
/// periodic inspection ran out as long as 2 years ago or is valid up to 10 years ahead, and a wish is needed from today to 2 years ahead. Null for a key that is not a day.
({DateTime first, DateTime last})? listingDateRange(String key, DateTime today) {
  DateTime years(int n) => DateTime.utc(today.year + n, today.month, today.day);
  switch (key) {
    case 'batchDate':
      return (first: years(-15), last: today);
    case 'inspectionValidTo':
      return (first: years(-2), last: years(10));
    case 'neededByDate':
      return (first: today, last: years(2));
  }
  return null;
}

/// Whether [text] is a day as the picker stores it: `YYYY-MM-DD`, western digits, a day that exists.
bool isListingDay(String text) {
  if (!RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(text)) return false;
  final DateTime? d = DateTime.tryParse('${text}T00:00:00Z');
  return d != null && d.toIso8601String().startsWith(text);
}

/// The sentence for a day outside the range its picker offers: «{label}: اختر يومًا بين 27 نوفمبر 2026 و27 نوفمبر 2028، أو امسح اليوم», the two ends in the app's day words, with their years.
/// It ends «أو امسح اليوم» because all three day questions are optional, and an inspection that ran out more than two years ago can only be cleared, never picked truthfully (the re-review's Arabic 3).
String listingDayOutOfRangeSentence(String label, ({DateTime first, DateTime last}) range) => '$label: اختر يومًا بين ${arabicFullDate(range.first)} و${arabicFullDate(range.last)}، أو امسح اليوم';

/// Everything wrong with the DAY answers of the questions [asked], by the id each is marked under: a day (`YYYY-MM-DD`) outside the range its picker offers ([listingDateRange], counted from
/// [today]) is refused, so a draft, an edit or an old answer cannot send what the picker would never have let the seller pick. An answer that is not a day (the free text an old row was
/// published with) is kept and sent as written, never marked; nor is one left empty. One problem per question, in the order [asked] has them.
List<ListingProblem> listingDayProblems(Iterable<SpecField> asked, Map<String, dynamic> specs, DateTime today) {
  final List<ListingProblem> problems = <ListingProblem>[];
  for (final SpecField f in asked) {
    if (!kListingDateKeys.contains(f.key)) continue;
    final Object? value = specs[f.key];
    final String text = value is String ? value.trim() : '';
    if (!isListingDay(text)) continue;
    final ({DateTime first, DateTime last}) range = listingDateRange(f.key, today)!;
    final DateTime day = DateTime.parse('${text}T00:00:00Z');
    if (day.isBefore(range.first) || day.isAfter(range.last)) {
      problems.add((field: ListingFieldIds.spec(f.key), message: listingDayOutOfRangeSentence(f.label, range)));
    }
  }
  return problems;
}

/// The sentence of a question of step 2 or step 3 whose written answer the content filter refuses: «{label}: فيه كلمات غير لائقة، عدّل الصياغة». Nothing has been published at that step, and
/// every other sentence of those steps opens with its question's name; the filter's own sentence («تعذر النشر: …») stays for the title, the description, the brand and the model of step 4,
/// for the other forms and for the publish errors (the re-review's Arabic 2, the lead's words).
String listingContentSentence(String label) => '$label: فيه كلمات غير لائقة، عدّل الصياغة';

/// [listingContentSentence] when the seller WROTE something into the answer to [f] that the content filter refuses, or null: a text answer, the text of a written «أخرى: …», and each
/// written item of a multi-choice (Guideline 1.2: every public field passes the one gate, the title and the description of step 4 as well). A declared option is the catalogue's own word and
/// is not read; a number is not text.
String? listingContentProblem(SpecField f, Object? value) {
  final List<String> written = <String>[
    if (value is String) value,
    if (value is List<dynamic>) ...value.whereType<String>(),
  ];
  for (final String text in written) {
    if (f.options.contains(text)) continue;
    if (ContentFilter.rejectionReason(text) != null) return listingContentSentence(f.label);
  }
  return null;
}

/// Everything wrong in step 2, in the order the questions are asked: [listingSpecProblems] (an answer the catalogue refuses, an «أخرى» not written, the cap on answers),
/// [listingDayProblems] (a day outside its picker's range) and [listingContentProblem] (words the content filter refuses, said under the question), one per question, the first
/// that applies. What the cap says of no one question comes first.
List<ListingProblem> listingStepTwoProblems({
  required ListingTypeSpec spec,
  required ListingOfferType offer,
  required Map<String, dynamic> specs,
  required DateTime today,
  Set<String> unwrittenOthers = const <String>{},
  Set<String> held = const <String>{},
}) {
  final List<SpecField> asked = askedInStepTwo(spec, offer, held: held);
  final List<({String key, String message})> catalogue = listingSpecProblems(spec, offer, specs, asked: asked, unwrittenOthers: unwrittenOthers);
  final List<ListingProblem> days = listingDayProblems(asked, specs, today);
  return <ListingProblem>[
    for (final ({String key, String message}) p in catalogue)
      if (p.key.isEmpty) (field: '', message: p.message),
    for (final SpecField f in asked) ...<ListingProblem>[
      for (final ({String key, String message}) p in catalogue)
        if (p.key == f.key) (field: ListingFieldIds.spec(p.key), message: p.message),
      // A question the catalogue already refused is not said twice: its day, then its words.
      if (!catalogue.any((({String key, String message}) p) => p.key == f.key))
        for (final ListingProblem d in days)
          if (d.field == ListingFieldIds.spec(f.key)) d,
      if (!catalogue.any((({String key, String message}) p) => p.key == f.key) && !days.any((ListingProblem d) => d.field == ListingFieldIds.spec(f.key)))
        if (listingContentProblem(f, specs[f.key]) case final String words) (field: ListingFieldIds.spec(f.key), message: words),
    ],
  ];
}

// ---------------------------------------------------------------- numbers

/// A number as the seller typed it, read the way [readFormNumber] reads a number box of [kind]: a plain number, a clean grouping the app writes itself («10,000» is 10000), or null for nothing, for anything that
/// is not a number and for a text with a mark or a second point the box KEEPS and names («4,5», «1.2.3»: never 45 or 1.23). A text the box names for its kind («10.000» in a price, «2.500» in a measured
/// quantity) still has its number here, so the gate's own checks (`decimalPlacesOf`) stay a second layer; whoever SENDS the number asks [listingNumberTextSentence] first. [kind] is required: the same text is
/// ten riyals in a price and thousands in a whole box, and a caller that forgot to say would read one as the other.
num? parseFormNumber(String text, {required NumberBoxKind kind}) => readFormNumber(text, kind).value;

/// What a quantity or a lowest order is, for [unit]: a counted unit's is a whole number, a measured unit's a measure of up to three decimals (`listingUnitDecimals`).
NumberBoxKind listingQuantityKind(String unit) => listingUnitDecimals(unit) == 0 ? NumberBoxKind.whole : NumberBoxKind.measure;

/// The sentence a goods step-3 number box (the quantity, the lowest order, the price) says for what it holds, or null: the words of [numberBoxSentence], bare (the question's frame carries its label), for a
/// text the box KEEPS and cannot read or must not send («4,5», «1.2.3», a price of «10.000», a measured «2.500»). Null for a digit after the point in a whole-number box, which keeps IN-3's own sentence
/// (`listingErrorWholeNumber`), and for what the box does not keep (letters, which the box refuses). The gate asks it first, so a named text says so and is never read as a different number.
String? listingNumberTextSentence(String text, NumberBoxKind kind) {
  final NumberTextProblem? problem = readFormNumber(text, kind).problem;
  return problem == null ? null : numberBoxSentence(problem, kind);
}

/// How many digits after the point [text] carries.
int decimalPlacesOf(String text) {
  final int dot = text.indexOf('.');
  return dot < 0 ? 0 : text.length - dot - 1;
}

/// The most riyals a price may be, and the most a quantity may be, as the API takes them (`DRAFT_BODY`, listing-routes.ts).
const num kMaxListingPrice = 100000000000;
const num kMaxListingQuantity = 99999999999;

/// What step 3 sends (§2.1): the unit, the quantity, the lowest order, the price and what it is per, for each mode. A rent has none of the first three, and
/// its period goes EVEN WITH NO PRICE: a rent «بالأسبوع» with the price left blank still says «إيجار أسبوعي · السعر عند الطلب».
class ListingSentShape {
  const ListingSentShape({required this.unit, required this.quantity, required this.minOrder, required this.price, required this.priceUnit});

  final String unit;
  final num quantity;
  final num minOrder;
  final num price;
  final ListingPriceUnit priceUnit;
}

ListingSentShape listingSentShape({
  required ListingMode mode,
  required String unit,
  required ListingPriceUnit? period,
  required String quantityText,
  required String minOrderText,
  required String priceText,
}) {
  final num price = parseFormNumber(priceText, kind: NumberBoxKind.money) ?? 0;
  if (mode.isTimed) {
    return ListingSentShape(unit: '', quantity: 0, minOrder: 0, price: price, priceUnit: period ?? ListingPriceUnit.unstated);
  }
  return ListingSentShape(
    unit: unit,
    quantity: parseFormNumber(quantityText, kind: listingQuantityKind(unit)) ?? 0,
    // A wish has no lowest order.
    minOrder: mode == ListingMode.sale ? (parseFormNumber(minOrderText, kind: listingQuantityKind(unit)) ?? 0) : 0,
    price: price,
    priceUnit: price > 0 ? ListingPriceUnit.perUnit : ListingPriceUnit.unstated,
  );
}

/// One thing wrong in a step of the publish form: the field it is about, by the id the form frames it under ([ListingFieldIds]), and the sentence to say
/// (goods plan §8.1). A field no frame is drawn for (the cap on answers) says its sentence in the banner only.
typedef ListingProblem = ({String field, String message});

/// The ids a field of the publish form is marked under (goods plan §3's «Field id» columns, §8.1): the form frames each by its id, a refusal of the server
/// is mapped onto one, and a mark clears when the field with that id changes.
abstract final class ListingFieldIds {
  static const String family = 'family';
  static const String group = 'group';
  static const String type = 'type';
  static const String offer = 'offer';
  static const String wantedKind = 'wantedKind';
  static const String unit = 'unit';
  static const String quantity = 'quantity';
  static const String minOrder = 'minOrder';
  static const String period = 'period';
  static const String price = 'price';
  static const String place = 'place';
  static const String title = 'title';
  static const String description = 'description';
  static const String brand = 'brand';
  static const String model = 'model';
  static const String photos = 'photos';

  /// A question of the catalogue (step 2, and the ones step 3 asks): `spec:` and its key.
  static String spec(String key) => 'spec:$key';
}

/// Everything wrong in step 3, in the plan's words (§3.3), in the order the fields are drawn: the unit (or the period), the questions bound to the unit, the
/// quantity, the lowest order, the price, the price terms. One problem per field. What cannot be said before something else is picked is not said: with no unit
/// the quantity and the lowest order are greyed and have no unit to be counted in, so the unit is the problem, and they are not.
List<ListingProblem> listingStepThreeProblems({
  required ListingTypeSpec spec,
  required ListingOfferType offer,
  required String unit,
  required ListingPriceUnit? period,
  required String quantityText,
  required String minOrderText,
  required String priceText,
  required Map<String, dynamic> specs,
  Set<String> unwrittenOthers = const <String>{},
}) {
  final ListingMode mode = listingModeOf(offer);
  final List<ListingProblem> problems = <ListingProblem>[];
  void ask(SpecField f) {
    final String? problem = listingAnswerProblem(f, specs[f.key], unwrittenOther: unwrittenOthers.contains(f.key)) ?? listingContentProblem(f, specs[f.key]);
    if (problem != null) problems.add((field: ListingFieldIds.spec(f.key), message: problem));
  }

  if (mode.isTimed) {
    if (period == null || !kListingPeriods.contains(period)) problems.add((field: ListingFieldIds.period, message: listingErrorPeriod(mode)));
  } else if (unit.trim().isEmpty) {
    problems.add((field: ListingFieldIds.unit, message: listingErrorUnit(mode)));
  } else {
    unitBoundFieldsFor(spec, offer, unit).forEach(ask);
    final NumberBoxKind quantityKind = listingQuantityKind(unit);
    final num? quantity = parseFormNumber(quantityText, kind: quantityKind);
    final int places = listingUnitDecimals(unit);
    // A text the box keeps and names («4,5», «1.2.3», a measured «2.500») is said by name first, before «no quantity»: it is not a quantity at all, or not the one the seller wrote.
    final String? quantityNamed = listingNumberTextSentence(quantityText, quantityKind);
    if (quantityNamed != null) {
      problems.add((field: ListingFieldIds.quantity, message: quantityNamed));
    } else if (quantity == null || quantity <= 0 || quantity > kMaxListingQuantity) {
      problems.add((field: ListingFieldIds.quantity, message: listingErrorQuantity(mode, unit)));
    } else if (decimalPlacesOf(quantityText.trim()) > places) {
      problems.add((field: ListingFieldIds.quantity, message: places == 0 ? listingErrorWholeNumber(unit) : listingErrorQuantity(mode, unit)));
    } else if (mode == ListingMode.sale && minOrderText.trim().isNotEmpty) {
      // Compared with the quantity, so said only once the quantity can be read.
      final num? least = parseFormNumber(minOrderText, kind: quantityKind);
      final String? leastNamed = listingNumberTextSentence(minOrderText, quantityKind);
      if (leastNamed != null) {
        problems.add((field: ListingFieldIds.minOrder, message: leastNamed));
      } else if (least == null || least < 0) {
        problems.add((field: ListingFieldIds.minOrder, message: listingErrorMinOrder(least ?? 0, quantity, unit)));
      } else if (decimalPlacesOf(minOrderText.trim()) > places) {
        // A fraction on a counted unit is its own mistake, said before the two are compared: «2.5 طن» typed, then the unit changed to «كيس», is not «أكبر من الكمية».
        problems.add((field: ListingFieldIds.minOrder, message: places == 0 ? listingErrorWholeNumber(unit) : listingErrorMinOrder(least, quantity, unit)));
      } else if (least > quantity) {
        problems.add((field: ListingFieldIds.minOrder, message: listingErrorMinOrder(least, quantity, unit)));
      }
    }
  }
  if (priceText.trim().isNotEmpty) {
    final num? price = parseFormNumber(priceText, kind: NumberBoxKind.money);
    // A price the box keeps and names («10.000»: ten, or ten thousand; «4,5») says so by name, and nothing is sent in its place.
    final String? priceNamed = listingNumberTextSentence(priceText, NumberBoxKind.money);
    if (priceNamed != null) {
      problems.add((field: ListingFieldIds.price, message: priceNamed));
    } else if (price == null || price <= 0 || price > kMaxListingPrice || decimalPlacesOf(priceText.trim()) > 2) {
      problems.add((field: ListingFieldIds.price, message: kFormErrorPrice));
    }
  }
  // The price terms, which are drawn under the price.
  priceTermFieldsFor(spec, offer, specs).forEach(ask);
  return problems;
}

/// The first thing wrong in step 3, or null: [listingStepThreeProblems]'s first.
String? validateStepThree({
  required ListingTypeSpec spec,
  required ListingOfferType offer,
  required String unit,
  required ListingPriceUnit? period,
  required String quantityText,
  required String minOrderText,
  required String priceText,
  required Map<String, dynamic> specs,
}) =>
    listingStepThreeProblems(
      spec: spec,
      offer: offer,
      unit: unit,
      period: period,
      quantityText: quantityText,
      minOrderText: minOrderText,
      priceText: priceText,
      specs: specs,
    ).firstOrNull?.message;

// ---------------------------------------------------------------- opening a listing

/// A listing, or a draft, opened in the form (§2.3, §10): the offer as one of the four modes, the unit and the period it was saved with, the price emptied where
/// it was a total, and anything the catalogue no longer offers cleared.
class ListingOpening {
  const ListingOpening({
    required this.offer,
    required this.period,
    required this.unit,
    required this.quantity,
    required this.minOrder,
    required this.price,
    required this.emptiedTotal,
    required this.specs,
    required this.model,
    required this.held,
  });

  /// The offer in one of the four modes, or null when the type no longer offers it.
  final ListingOfferType? offer;
  final ListingPriceUnit? period;
  final String unit;
  final String quantity;
  final String minOrder;
  final String price;

  /// The total a sale (or a wish) was priced as, which was emptied: the price is asked again, per unit or per period, with a note that says what it was.
  final num? emptiedTotal;
  final Map<String, dynamic> specs;

  /// The model the form opens with: the one the good held, or (an old part holding a number it never wrote in the model) that number ([_foldPartNumberOnOpen]).
  final String model;

  /// The questions of [kNeverAskedOfType] this row is still ASKED, to pass as `held` to [askedFor] and its callers: an old part's «رقم القطعة» that could not fold into [model]. Empty for a new good, a folded part and every other type.
  final Set<String> held;
}

/// The offer an old key reads as in the form: `clearance` and `exchange` are «للبيع»; the four old rents are «للإيجار».
ListingOfferType foldOfferForForm(ListingOfferType stored) {
  switch (listingModeOf(stored)) {
    case ListingMode.sale:
      return ListingOfferType.sale;
    case ListingMode.rent:
      return ListingOfferType.rent;
    case ListingMode.wantedBuy:
      return ListingOfferType.wantedBuy;
    case ListingMode.wantedRent:
      return ListingOfferType.wantedRent;
  }
}

/// The period a rent (or a wish to rent) opens with: the stored time unit when it has one, whatever the old offer was named for; else the one the old key is
/// named for (daily and withOperator a day, weekly a week, monthly a month); else none.
ListingPriceUnit? foldPeriodForForm(ListingOfferType stored, ListingPriceUnit? storedUnit) {
  if (!listingModeOf(stored).isTimed) return null;
  if (storedUnit != null && kListingPeriods.contains(storedUnit)) return storedUnit;
  switch (stored) {
    case ListingOfferType.dailyRent:
    case ListingOfferType.withOperator:
      return ListingPriceUnit.perDay;
    case ListingOfferType.weeklyRent:
      return ListingPriceUnit.perWeek;
    case ListingOfferType.monthlyRent:
      return ListingPriceUnit.perMonth;
    default:
      return null;
  }
}

/// An answer a question has not been given: absent, null or blank.
bool _unanswered(Object? answer) => '${answer ?? ''}'.trim().isEmpty;

/// [answer] as a whole number: 16 and 16.0 are 16, 16.5 and anything that is not a number are none.
int? _wholeNumber(Object? answer) => answer is num && answer.isFinite && answer == answer.truncate() ? answer.truncate() : null;

/// The type's own declaration of [key], or null.
SpecField? _declaredOf(ListingTypeSpec spec, String key) {
  for (final SpecField f in spec.fields) {
    if (f.key == key) return f;
  }
  return null;
}

/// FOLDS on open (goods catalogue C1): a question the form no longer asks ([kNeverAskedOfType]) whose old answer MEANS exactly what an asked question answers is copied into it, so a save does not lose it. Only for the named type,
/// only into a question with no answer yet, and never an invented one: where the meaning does not map exactly, nothing is copied. The source key stays in the opened answers and is dropped on save (an edit sends only what [askedFor] asks).
///
/// A rebar's «القطر» in millimetres, a whole number, is its «القطر» chip when that exact chip exists (never «أخرى»); its «الدرجة أو الرتبة» is its «درجة الحديد» when, trimmed, it is exactly one of that question's options other than «أخرى»
/// (a retired one too: an old «Grade 40» is copied as it is, and [_foldRenamedChipsOnOpen], which runs after, opens it as «درجة 40»; goods B16).
void _foldRebarOnOpen(ListingTypeSpec spec, Map<String, dynamic> specs) {
  if (spec.key != 'rebar') return;
  final SpecField? diameter = _declaredOf(spec, 'rebarDiameter');
  final int? millimetres = _wholeNumber(specs['diameterMm']);
  if (diameter != null && millimetres != null && _unanswered(specs['rebarDiameter'])) {
    final String chip = '$millimetres مم';
    if (chip != kOtherOption && diameter.options.contains(chip)) specs['rebarDiameter'] = chip;
  }
  final SpecField? grade = _declaredOf(spec, 'rebarGrade');
  final Object? written = specs['gradeText'];
  if (grade != null && written is String && _unanswered(specs['rebarGrade'])) {
    final String option = written.trim();
    if (option.isNotEmpty && option != kOtherOption && grade.options.contains(option)) specs['rebarGrade'] = option;
  }
}

/// «مقاس خاص» of a concrete block, the retired chip of «المقاس» (`blockSize`) that said a special size and left nowhere to write it (goods catalogue C2).
const String _specialBlockSize = 'مقاس خاص';

/// A concrete block whose «المقاس» is «مقاس خاص» and whose piece's «المقاس» (`dimensions`, no longer asked of a block, C1) holds the size opens with the size written in «أخرى»: `blockSize` becomes «أخرى: {the size}», the
/// one fold that REPLACES an answer, because the retired chip meant only «a special size» and the written size is what it was waiting for. The size is cleaned as the «أخرى» box cleans what is typed ([withoutOtherForbidden]) and trimmed,
/// and must come to 1 to [kOtherTextMax] characters, which is what the server keeps of a written «أخرى»; any other answer to `blockSize`, no size, a size that is not a text, one that is too long, or one that STARTS with «أخرى»
/// ([kOtherOption], once cleaned and trimmed: «أخرى», «أخرى:» or «أخرى: 50×20×25» would come out as «أخرى: أخرى…», the word twice) folds nothing, and the chip stays selected. `dimensions` stays in the answers and is dropped on a save, as every
/// question no longer asked is.
void _foldBlockSizeOnOpen(ListingTypeSpec spec, Map<String, dynamic> specs) {
  if (spec.key != 'concreteBlock' || specs['blockSize'] != _specialBlockSize) return;
  final Object? size = specs['dimensions'];
  if (size is! String) return;
  final String text = withoutOtherForbidden(size).trim();
  if (text.isEmpty || text.length > kOtherTextMax || text.startsWith(kOtherOption)) return;
  specs['blockSize'] = otherAnswer(text);
}

/// A bag type's «عدد القطع» under a pallet is the number of bags on it: copied into «عدد الأكياس في الطبلية» only when the KEPT unit is «طبلية» (the caller's check), the answer is a whole number inside that question's range, and the
/// question has no answer yet.
void _foldPiecesIntoPalletCount(ListingTypeSpec spec, Map<String, dynamic> specs) {
  final SpecField? pallet = _declaredOf(spec, _palletCountKey);
  final int? pieces = _wholeNumber(specs[_piecesPerUnitKey]);
  if (pallet == null || pieces == null || !_unanswered(specs[_palletCountKey])) return;
  final num? least = pallet.min, most = pallet.max;
  if ((least != null && pieces < least) || (most != null && pieces > most)) return;
  specs[_palletCountKey] = pieces;
}

/// «طريقة التشغيل» of a demolition hammer (goods catalogue C4).
const String _hammerDriveKey = 'hammerDrive';

/// What an old hammer's «النوع» said of how it works: the two chips of the kind that named a drive («هوائية», «هيدروليكية»; retired since C4) and the chip of «طريقة التشغيل» each is.
const Map<String, String> _hammerKindDrive = <String, String>{'هوائية': 'هوائي (كمبروسر)', 'هيدروليكية': 'هيدروليك'};

/// What an old hammer's «مصدر الطاقة» (no longer asked of it) said of how it works, where it is EXACTLY a chip of «طريقة التشغيل»: «بنزين». «كهرباء» is not one (it says neither a cord nor a battery, which the new question tells apart), and «ديزل», «هجين» and «يدوي» are
/// none of the six.
const Map<String, String> _hammerPowerDrive = <String, String>{'بنزين': 'بنزين'};

/// A demolition hammer's old answers about how it works are opened as «طريقة التشغيل» (goods catalogue C4). Only for a hammer, only into an answer that is EMPTY, and only where the old answers say ONE chip, and say it without a second, different word beside it:
///  * the KIND says «هوائية» or «هيدروليكية» ([_hammerKindDrive]): it folds only while the power source says NOTHING more, that is, is empty, «أخرى» or a written «أخرى: …» (what the old hint told the seller of a pneumatic or a hydraulic hammer to pick, because the chips
///    were fuels and electricity). A power source that is any other word beside it («كهرباء», «ديزل», «يدوي», «هجين», «بنزين») is a second answer about the same thing, and it may well disagree (an electric hammer with a pneumatic action): nothing folds, and the seller is asked;
///  * the POWER SOURCE says «بنزين» ([_hammerPowerDrive]): it folds only where the kind names no drive (any other kind, or none), so «هوائية» with «بنزين» folds nothing;
///  * «كهرباء» never folds, from either side, and neither does any other pair.
/// «أخرى» and its written form are in no map, so they never become a chip. The source answers stay in [specs] (the kind stays selected: a retired chip is still drawn when stored) and the power source is dropped on a save, as every question no longer asked is.
void _foldHammerOnOpen(ListingTypeSpec spec, Map<String, dynamic> specs) {
  if (spec.key != 'demolitionHammer' || !_unanswered(specs[_hammerDriveKey])) return;
  final SpecField? drive = _declaredOf(spec, _hammerDriveKey);
  if (drive == null) return;
  final Object? kind = specs['hammerKind'], power = specs['powerSource'];
  final String? fromKind = kind is String ? _hammerKindDrive[kind] : null;
  final String? chip;
  if (fromKind != null) {
    chip = _unanswered(power) || isOtherAnswer(power) ? fromKind : null;
  } else {
    chip = power is String ? _hammerPowerDrive[power] : null;
  }
  if (chip != null && chip != kOtherOption && drive.options.contains(chip)) specs[_hammerDriveKey] = chip;
}

/// The chips a question RENAMED, old chip -> new chip (goods catalogue C5f): type -> question -> old chip -> new chip. A chip that carried an English word in parentheses («ذراع طويل (Long Reach)») is given its Arabic trade term («ذراع طويل (لونج ريتش)»): the catalogue keeps
/// the old chip as an option and retires it (so a stored answer is valid and an old app is never refused) and puts the new chip in its place. 9 types, 9 questions, 15 chips; every question is the type's OWN, and each key is declared by one type only.
/// A rebar's «درجة الحديد» (goods B16) says «درجة» for the English «Grade» and keeps what the mill stamps: the standard's code «ASTM A615» and the «S» of «60S».
/// Its fold runs AFTER [_foldRebarOnOpen], which copies an old «الدرجة أو الرتبة» that is one of the options (a retired one too), so an old «Grade 40» written there opens as «درجة 40». The table is read only by
/// [_foldRenamedChipsOnOpen], which opens a row (or a draft) holding an old chip with the new one picked, so a question never draws two chips for one meaning. A rename has no second key to copy from, so the fold has no «empty target»: it replaces the answer it was given.
///
/// LIVE since goods catalogue C5b renamed the catalogue and the seed (it shipped inert in C5f, while no declaration listed a new chip): the fold writes a chip only where the type's declaration lists it, and every declaration of these nine questions does now. The seed is deployed before the app
/// that holds the new chips, because the server drops a choice that is not among its options. Reversible by deleting a row. The Arabic words are the word check's (review-c5-words), not verified on the market.
const Map<String, Map<String, Map<String, String>>> kRenamedChips = <String, Map<String, Map<String, String>>>{
  'excavator': <String, Map<String, String>>{
    'excavatorClass': <String, String>{'ذراع طويل (Long Reach)': 'ذراع طويل (لونج ريتش)', 'هدم عالي (High Reach)': 'هدم عالي (هاي ريتش)'},
  },
  'towerCrane': <String, Map<String, String>>{
    'craneKind': <String, String>{'أفقي الذراع (Hammerhead)': 'أفقي الذراع (هامرهيد)', 'مائل الذراع (Luffing)': 'مائل الذراع (لافينج)'},
  },
  'demolitionHammer': <String, Map<String, String>>{
    'hammerKind': <String, String>{'مطرقة كبيرة (Breaker)': 'مطرقة كبيرة (بريكر)'},
  },
  'scaffoldFrame': <String, Map<String, String>>{
    'systemType': <String, String>{'كابلوك (Cuplock)': 'كابلوك'},
  },
  'tyresWheels': <String, Map<String, String>>{
    'tyreKind': <String, String>{'مصمت (Solid)': 'مصمت (سوليد)'},
  },
  'curtainWall': <String, Map<String, String>>{
    'facadeSystem': <String, String>{'ستيك (Stick)': 'ستيك'},
  },
  'elevator': <String, Map<String, String>>{
    'driveSystem': <String, String>{'جر بتروس (Traction)': 'جر بالحبال (تراكشن)'},
  },
  'weldingMachine': <String, Map<String, String>>{
    'weldingMachineKind': <String, String>{'MIG': 'لحام سلك (ميج)', 'TIG': 'لحام أرجون (تيج)'},
  },
  'rebar': <String, Map<String, String>>{
    'rebarGrade': <String, String>{
      'Grade 40': 'درجة 40',
      'Grade 60 (ASTM A615)': 'درجة 60 (ASTM A615)',
      'Grade 75': 'درجة 75',
      'مقاوم للزلازل (Grade 60S)': 'مقاوم للزلازل (درجة 60S)',
    },
  },
};

/// A renamed chip opens as its new chip (goods catalogue C5f). For each question [kRenamedChips] names for the TYPE, an answer that is a text EXACTLY equal to an old chip (no trim, no prefix: «أخرى: …» never folds, and neither does the same words under another type or another question)
/// is replaced by the new chip, and only when the type's own declaration of the question lists the new chip among its options (the guard that kept the fold inert until C5b renamed the catalogue, and that still stops it writing a chip a declaration does not list). An absent, blank or non-text answer is left as it is: nothing is invented. The answer
/// is replaced, not copied, because it is the one answer under the one key.
void _foldRenamedChipsOnOpen(ListingTypeSpec spec, Map<String, dynamic> specs) {
  final Map<String, Map<String, String>>? questions = kRenamedChips[spec.key];
  if (questions == null) return;
  for (final MapEntry<String, Map<String, String>> q in questions.entries) {
    final Object? stored = specs[q.key];
    final String? chip = stored is String ? q.value[stored] : null;
    if (chip != null && (_declaredOf(spec, q.key)?.options.contains(chip) ?? false)) specs[q.key] = chip;
  }
}

/// «رقم القطعة» of the eight spare-part types ([kNeverAskedOfType]).
const String _partNumberKey = 'partNumber';

/// A model and a number that read the same (goods catalogue C3, Q2 of the review): the same letters and digits whatever the spacing and the case of the Latin letters, so a model typed «p550777» or «P 550777» for the number
/// «P550777» already says it. Only used to compare: the model keeps what the seller typed.
String _sameWriting(String text) => text.replaceAll(RegExp(r'\s+'), '').replaceAllMapped(RegExp('[a-z]'), (Match m) => m[0]!.toUpperCase());

/// The answers of step 2 a DRAFT keeps (goods catalogue C3, Q1 of the review): all of them but an old part's «رقم القطعة», which is kept only while the form HOLDS it ([held], [askedFor]). A number that folded into the model is the
/// model's now: kept in the draft as well, the next restore would fold it again (back into a model the seller emptied) or, after the seller typed another model, hold it, and a new part would be sent with the number it never asked.
Map<String, dynamic> specsKeptInDraft(Map<String, dynamic> specs, Set<String> held) => <String, dynamic>{
      for (final MapEntry<String, dynamic> e in specs.entries)
        if (e.key != _partNumberKey || held.contains(_partNumberKey)) e.key: e.value,
    };

/// An old part's «رقم القطعة» (step 2, no longer asked) is opened in the one box that asks it now, «الموديل أو رقم القطعة» (`model`, step 5; goods catalogue C3). It FOLDS into [model] only for a type that is never asked
/// the number ([kNeverAskedOfType], in [mode]) and declares it, only into a model that is EMPTY (after the trim), and only when the number, trimmed, is 1 to [kListingModelMaxLength] CODE POINTS (`runes`, the server's unit: an
/// emoji is one, and a letter with its marks is as many as it has); the source answer stays in [specs] and is dropped on a save. A model that already says the same thing (the same letters and digits as the number, whatever the spacing
/// and the case of Latin letters: [_sameWriting]) has nothing to fold and loses nothing, and keeps what the seller typed.
///
/// Where it cannot fold (the model holds something else, or the number is longer than the box takes) the number is not lost: the row is still asked it in step 2, `held` ([askedFor]), so a save sends it back. An answer of nothing
/// (absent, blank) is neither folded nor held.
({String model, Set<String> held}) _foldPartNumberOnOpen(ListingTypeSpec spec, ListingMode mode, Map<String, dynamic> specs, String model) {
  final Object? written = specs[_partNumberKey];
  if (written is! String || _declaredOf(spec, _partNumberKey) == null || !_neverAskedOfType(spec.key, _partNumberKey, mode)) return (model: model, held: const <String>{});
  final String number = written.trim();
  final String typed = model.trim();
  if (number.isEmpty || _sameWriting(typed) == _sameWriting(number)) return (model: model, held: const <String>{});
  if (typed.isEmpty && codePointCount(number) <= kListingModelMaxLength) return (model: number, held: const <String>{});
  return (model: model, held: const <String>{_partNumberKey});
}

ListingOpening openListingInForm({
  required ListingTypeSpec? spec,
  required ListingOfferType stored,
  required ListingPriceUnit? storedPriceUnit,
  required String unit,
  required String quantity,
  required String minOrder,
  required String price,
  required Map<String, dynamic> specs,
  required String model,
}) {
  final ListingOfferType offer = foldOfferForForm(stored);
  final ListingMode mode = listingModeOf(offer);
  final bool offered = spec == null || spec.offerTypes.contains(offer);
  final Map<String, dynamic> folded = <String, dynamic>{...specs};
  if (stored == ListingOfferType.withOperator && '${folded['withOperator'] ?? ''}'.trim().isEmpty) folded['withOperator'] = 'مع مشغل';
  // A hire of scaffolding or formwork published before «التركيب والفك» said «مشمول» with the yes-or-no «التركيب والفك مشمول»; the form no longer asks that one beside the new
  // question, and a save replaces the whole answers, so it opens as «مشمول» in the new question: the seller sees it, may change it, and the published «مشمول» is not lost.
  // Nothing else of the old row is carried.
  if (offered && mode == ListingMode.rent && (spec?.fields.any((SpecField f) => f.key == 'installDismantle') ?? false) && folded['installationIncluded'] == true &&
      '${folded['installDismantle'] ?? ''}'.trim().isEmpty) {
    folded['installDismantle'] = kInstallDismantleIncluded;
  }
  if (offered && spec != null) _foldRebarOnOpen(spec, folded);
  if (offered && spec != null) _foldBlockSizeOnOpen(spec, folded);
  // Before the hired-mode return below: a hire of a hammer folds as a sale does.
  if (offered && spec != null) _foldHammerOnOpen(spec, folded);
  // A chip the catalogue renamed (an English word made Arabic) opens as the new chip, in every mode, so a hire and a wish fold as a sale does. Live since goods catalogue C5b (C5f shipped it inert, until a declaration listed the new chip).
  // After the rebar fold above, so an old rebar's «الدرجة أو الرتبة» copied into «درجة الحديد» as a retired «Grade …» opens as its «درجة …» (goods B16).
  if (offered && spec != null) _foldRenamedChipsOnOpen(spec, folded);
  // The model is the one thing a fold moves OUT of the answers (an old part's number), so it goes in and comes out of the opening, and BOTH doors of the form (an edit and a draft) take it from here: a model read after the opening would overwrite it.
  ({String model, Set<String> held}) part = (model: model, held: const <String>{});
  if (offered && spec != null) part = _foldPartNumberOnOpen(spec, mode, folded, model);

  final num? typedPrice = parseFormNumber(price, kind: NumberBoxKind.money);
  if (mode.isTimed) {
    final ListingPriceUnit? period = foldPeriodForForm(stored, storedPriceUnit);
    // An old wish to rent budgeted as a whole (the old default for a wish) or with no period: a number that is nobody's «per», which would read as a
    // price per the period the seller picks next. Emptied, and asked again with the period, under a note that says what it was. The old SELLER's rents keep
    // §2.3's rule: their period is the one the old key is named for, and their price is that period's.
    num? emptiedBudget;
    String keptBudget = price;
    if (offered && stored == ListingOfferType.wantedRent && period == null && typedPrice != null && typedPrice > 0) {
      emptiedBudget = typedPrice;
      keptBudget = '';
    }
    return ListingOpening(
      offer: offered ? offer : null,
      period: offered ? period : null,
      unit: '',
      quantity: '',
      minOrder: '',
      price: keptBudget,
      emptiedTotal: emptiedBudget,
      specs: folded,
      model: part.model,
      held: part.held,
    );
  }

  String keptUnit = unit.trim();
  if (keptUnit.isNotEmpty && spec != null && !spec.units.contains(keptUnit)) keptUnit = '';
  if (offered && spec != null && keptUnit == _palletUnit && _countsPallets(spec)) _foldPiecesIntoPalletCount(spec, folded);
  // An old total, or a time unit on a sale (nobody's «per»): the price of the whole lot, which a unit price is not. Asked again, unless the lot is exactly one of
  // the thing, when the two are the same number (§2.3). No quantity (an old wish, a lot sold by its price) is not one: the number is the whole of what was asked.
  final num? howMany = parseFormNumber(quantity, kind: listingQuantityKind(keptUnit));
  final bool notPerUnit = storedPriceUnit == ListingPriceUnit.total || (storedPriceUnit != null && storedPriceUnit.isTimed);
  num? emptied;
  String keptPrice = price;
  if (notPerUnit && typedPrice != null && typedPrice > 0 && howMany != 1) {
    emptied = typedPrice;
    keptPrice = '';
  }
  return ListingOpening(
    offer: offered ? offer : null,
    period: null,
    unit: keptUnit,
    quantity: quantity,
    minOrder: mode == ListingMode.sale ? minOrder : '',
    price: keptPrice,
    emptiedTotal: emptied,
    specs: folded,
    model: part.model,
    held: part.held,
  );
}
