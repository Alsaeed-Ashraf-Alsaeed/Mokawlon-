// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The property form's hints (the owner, 19 Nov 2026, first-hand: «add hints below each field to describe what the field
 * does»; the app's aedc0800): one line under every question saying what to enter, what the picked type is under the type
 * chips, what the picked offer means under the offer chips, and the lines under the form's own fields.
 *
 * Form copy only: never stored, never sent, and no validation reads it.
 *
 * A STAND-IN for the generated mirror. The app keeps a question's line on its question (`SpecField.hint`), a type's on
 * `PropertyTypeSpec.description` and an offer's on `PropertyOfferType.hint` / `.priceHint` / `.extraLicenceHint`, all in
 * mobile-app/lib/data/properties/property_schema.dart; backend/tools/generate_property_schema.mjs emits none of them into
 * `@/lib/generated/propertySchema` yet. propertyHints.test.ts parses the Dart and holds every line here to it, word for
 * word, for every question of every type under every offer, so a hint the app rewords fails here first. Once the
 * generator emits them, these tables give way to the mirror's own fields.
 *
 * Shaped as rows, so the catalogue's next change is data and not code: a question's line is found by its key
 * (`SPEC_HINTS`) unless its type asks it in other words (`SPEC_HINTS_BY_TYPE`: an office's «عدد الغرف» is not a home's
 * «عدد غرف النوم»); a new type is a row of `TYPE_DESCRIPTIONS`, a new question a row of `SPEC_HINTS`, a new offer a row
 * of `OFFER_HINTS`.
 */

/** What an offer says under the form: its line under the offer chips, under the price, and under its extra licence. */
export interface OfferHints {
  /** `PropertyOfferType.hint`: what the offer means, drawn under the offer chips once it is picked. */
  hint: string;
  /** `PropertyOfferType.priceHint`: what the price is under this offer, the line under «السعر». */
  priceHint: string;
  /** `PropertyOfferType.extraLicenceHint`: who issues the offer's own licence; present exactly when the offer has one. */
  extraLicenceHint?: string;
}

/** Own keys only: a key such as «constructor» names no question, whatever `Object.prototype` holds. */
function own<T>(table: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}

/** The line under each question, by the question's key: the words most types ask it in. */
export const SPEC_HINTS: Readonly<Record<string, string>> = {
  rooms: "غرف النوم فقط — لا تحسب الصالات والمجالس ودورات المياه والمطبخ",
  livingRooms: "غرف الجلوس العائلية — لا تحسب المجلس",
  bathrooms: "كل دورات المياه في العقار، الكاملة منها والصغيرة",
  kitchenInstalled: "خزائن المطبخ ومغسلته مركّبة وجاهزة للاستخدام",
  floorNumber: "الدور الذي تقع فيه الوحدة — اكتب 0 للدور الأرضي",
  elevator: "يوجد مصعد يصل إلى الوحدة",
  parkingCount: "مواقف السيارات المخصصة لهذا العقار وحده",
  furnished: "هل تُسلَّم الوحدة بأثاثها؟",
  aircon: "نوع التكييف المركّب الآن",
  balcony: "مساحة خارجية مفتوحة متصلة بالوحدة",
  maidRoom: "غرفة مستقلة للعاملة المنزلية",
  roofRights: "يحق لساكن الوحدة وحده استخدام السطح",
  separateMeter: "للوحدة عداد كهرباء خاص بها لا تتقاسمه مع غيرها",
  facing: "الاتجاه الذي يطل عليه مدخل العقار أو شارعه",
  allowedOccupants: "لمن تؤجر: عوائل أو عزّاب أو الجميع",
  condition: "جديد: لم يُستخدم من قبل · مستعمل: سُكن أو استُخدم",
  ageYears: "كم سنة مضت على اكتمال البناء — اكتب 0 إن كان جديدًا",
  paymentSchedule: "كيف تُقسَّط قيمة الإيجار خلال مدة العقد",
  deposit: "مبلغ يُرد عند نهاية العقد إذا سُلِّم العقار سليمًا",
  billsIncluded: "الكهرباء والماء ضمن قيمة الإيجار",
  availableFrom: "أول يوم يمكن السكن فيه — مثال: فورًا، أو 1 رجب",
  minimumTermMonths: "أقل عدد أشهر تقبل التأجير له",
  majlis: "غرف استقبال الضيوف، غالبًا قرب المدخل",
  privateEntrance: "باب مستقل للوحدة لا يشاركها فيه أحد",
  driverRoom: "غرفة مستقلة للسائق، غالبًا قرب المدخل",
  floors: "أدوار المبنى فوق الأرض، دون الملحق العلوي والقبو",
  kitchens: "يشمل المطبخ الداخلي والخارجي إن وُجد",
  builtArea: "مجموع مساحة الأدوار المبنية كما في رخصة البناء",
  annexesCount: "وحدات صغيرة مبنية على السطح أو في الحوش",
  pool: "مسبح داخل حدود العقار",
  heatedPool: "يمكن تدفئة ماء المسبح في الشتاء",
  garden: "مساحة مفتوحة داخل سور العقار",
  basement: "دور تحت مستوى الأرض",
  internalStairs: "درج داخل البيت يصل بين أدواره دون الخروج منه",
  finishing: "مستوى التشطيب الآن — عظم: هيكل بلا تشطيب",
  buildingPermit: "اختياري — يرى الزائر شارة «رخصة بناء» لا الرقم",
  streetsCount: "كم شارعًا يحيط بالعقار — شارعان أو أكثر يعني موقع زاوية",
  streetWidth: "عرض الشارع الذي تطل عليه الواجهة بالمتر — مثال: 15",
  utilities: "الخدمات المتصلة بالعقار فعلًا اليوم",
  apartmentsCount: "الشقق السكنية في المبنى، إن وُجدت",
  shopsCount: "المحلات في الدور الأرضي أو على الواجهة",
  elevatorsCount: "المصاعد العاملة في المبنى",
  annualIncome: "إجمالي ما يدرّه العقار من إيجارات في السنة الآن",
  occupancyRate: "نسبة الوحدات المؤجرة الآن — مثال: 90",
  residentsCount: "كم شخصًا يسكن الشقة أو البيت غير المستأجر الجديد",
  privateBathroom: "دورة مياه داخل الغرفة لا يشاركها أحد",
  kitchenAccess: "يحق للمستأجر الطبخ في مطبخ السكن",
  internet: "إنترنت ضمن قيمة الإيجار",
  mealsIncluded: "وجبات يومية ضمن قيمة الإيجار",
  bedsInRoom: "كم شخصًا ينام في الغرفة نفسها، بمن فيهم المستأجر الجديد — مثال: 3",
  residentKind: "من يسكن عادةً: موظفون أو طلاب أو عمال",
  homeArea: "مساحة الشقة أو البيت كله بالمتر المربع — اختياري",
  reception: "مكتب استقبال للضيوف أو المراجعين",
  housekeeping: "تنظيف دوري للوحدة ضمن السعر",
  tourismLicense: "اختياري — يرى الزائر شارة «مرخّص من وزارة السياحة» لا الرقم",
  weekendPrice: "سعر الليلة يومي الخميس والجمعة، إن اختلف عن السعر العادي",
  holidayPrice: "سعر الليلة في الأعياد والإجازات الرسمية",
  unitsCount: "عدد الوحدات كلها",
  unitTypes: "اختر كل أنواع الوحدات الموجودة",
  amenities: "المرافق المشتركة المتاحة للسكان",
  capacity: "أكبر عدد من الأشخاص يستوعبه المكان في وقت واحد",
  municipalLicense: "اختياري — يرى الزائر شارة «رخصة بلدية» لا الرقم",
  bedrooms: "الغرف المخصصة للمبيت فقط",
  twoSections: "مجلسان أو قاعتان بمدخلين منفصلين",
  playground: "ملعب كرة قدم أو طائرة أو ألعاب داخل المكان",
  sittingAreas: "جلسات في الهواء الطلق داخل المكان",
  tentsCount: "عدد الخيام أو بيوت الشعر أو الأجنحة",
  power: "تتوفر كهرباء أو مولد في الموقع",
  water: "يتوفر ماء في الموقع",
  plantedArea: "المساحة المزروعة فعلًا من المزرعة",
  well: "بئر ماء داخل حدود العقار",
  wellLicense: "اختياري — يرى الزائر شارة «رخصة بئر» لا الرقم",
  pump: "مضخة لسحب الماء من البئر",
  palmsCount: "عدد النخيل في المزرعة",
  treesCount: "عدد الأشجار غير النخيل",
  housing: "بيت أو استراحة أو سكن عمال داخل المزرعة",
  walled: "يحيط بها سور من كل الجهات",
  barns: "حظائر لتربية المواشي",
  deedType: "نوع صك الملكية الحالي",
  frontageWidth: "طول واجهة المكان على الشارع بالمتر",
  ceilingHeight: "من الأرض إلى السقف بالمتر — مهم للرفوف والمعدات",
  mezzanine: "دور نصفي داخل المحل فوق مستوى الأرض",
  locationKind: "أين يقع المحل",
  permittedActivity: "النشاط الذي تسمح به البلدية للموقع — مثال: مطعم، صيدلية",
  hasBathroom: "دورة مياه داخل المكان",
  hasStorage: "مستودع صغير ملحق بالمكان",
  currentLeaseEnd: "متى ينتهي عقد المستأجر الحالي — مثال: رمضان 1448",
  currentRent: "ما يدفعه المستأجر الحالي للمالك في السنة",
  includesFixtures: "الديكور والتجهيزات والمعدات تنتقل مع المحل",
  sharedServices: "استقبال وقاعة اجتماعات مشتركة مع بقية المكاتب",
  businessCenter: "المكتب داخل مركز أعمال مُدار",
  leasableArea: "مجموع مساحات المحلات القابلة للتأجير",
  anchorTenants: "أكبر مستأجر في المركز — مثال: سوبرماركت",
  officesCount: "الوحدات المكتبية في المبنى كله",
  roomsCount: "غرف النزلاء في الفندق كله",
  starRating: "تصنيف الفندق الرسمي من وزارة السياحة",
  restaurant: "مطعم داخل الفندق",
  equippedKitchen: "مطبخ بمعداته وجاهز للتشغيل",
  outdoorSeating: "جلسات خارج المطعم أو على الرصيف",
  hallsCount: "عدد القاعات المستقلة في المبنى",
  pumpsCount: "عدد مضخات الوقود العاملة",
  hasStore: "سوبرماركت أو بقالة داخل المحطة",
  hasWorkshop: "ورشة صيانة أو مغسلة سيارات في المحطة",
  operatingCompany: "الشركة التي تشغّل المحطة الآن، إن وُجدت",
  equipped: "الأجهزة الرياضية موجودة وتبقى مع الصالة",
  sauna: "ساونا أو مسبح داخل الصالة",
  healthLicense: "اختياري — يرى الزائر شارة «ترخيص صحي» لا الرقم",
  classroomsCount: "عدد الفصول الدراسية في المبنى",
  educationLicense: "اختياري — يرى الزائر شارة «ترخيص تعليمي» لا الرقم",
  doorsCount: "أبواب الدخول والتحميل في المبنى",
  floorType: "مادة أرضية المبنى",
  loadingYard: "ساحة لوقوف الشاحنات وتحميلها",
  officeAnnex: "مكتب إداري داخل المبنى أو ملحق به",
  threePhasePower: "كهرباء صناعية لتشغيل المكائن الكبيرة",
  powerCapacity: "قدرة الكهرباء الواصلة للمبنى بالكيلو فولت أمبير",
  coldStorage: "غرف تبريد أو تجميد للأغذية أو الأدوية",
  highwayDistance: "المسافة بالكيلومتر إلى أقرب طريق رئيسي",
  industrialLicense: "اختياري — يرى الزائر شارة «رخصة صناعية» لا الرقم",
  groundFloor: "المخزن في الدور الأرضي",
  ventilated: "فتحات تهوية أو شفاطات هواء",
  covered: "السقف يغطي المساحة كلها",
  planNumber: "رقم المخطط كما في الصك",
  parcelNumber: "رقم القطعة داخل المخطط كما في الصك",
  northLength: "طول حد الأرض من جهة الشمال بالمتر، كما في الصك",
  southLength: "طول حد الأرض من جهة الجنوب بالمتر، كما في الصك",
  eastLength: "طول حد الأرض من جهة الشرق بالمتر، كما في الصك",
  westLength: "طول حد الأرض من جهة الغرب بالمتر، كما في الصك",
  levelled: "الأرض مستوية لا تحتاج إلى دفن أو تسوية",
  approvedPlan: "داخل مخطط معتمد من الأمانة أو البلدية",
  buildRatio: "أقصى نسبة من مساحة الأرض يُسمح بالبناء عليها",
  allowedFloors: "أقصى عدد أدوار تسمح به أنظمة البناء في الموقع",
  parcelsCount: "عدد القطع المعروضة في المخطط",
  servicesReady: "الكهرباء والماء والطرق واصلة إلى المخطط",
  carsCount: "كم سيارة يتسع لها الموقف",
  entranceHeight: "أقصى ارتفاع لمركبة تدخل الموقف، بالمتر",
  guarded: "حارس أو كاميرات مراقبة في الموقف",
  boardWidth: "عرض اللوحة الإعلانية بالمتر",
  boardHeight: "ارتفاع اللوحة الإعلانية بالمتر",
  lit: "اللوحة مضاءة ليلًا",
  trafficNotes: "الشارع وكثافة المرور وما يراه المارة",
  developer: "الشركة المطوّرة للمشروع",
  deliveryDate: "متى يُتوقع تسليم الوحدات — مثال: 2028",
  paymentPlan: "كيف تُدفع قيمة الوحدة — مثال: 10٪ حجز والباقي على مراحل البناء",
  completionRatio: "كم أُنجز من الهيكل الإنشائي — مثال: 60",
  completedFloors: "عدد الأدوار التي اكتمل هيكلها",
};

/** Where a type asks a question in other words, the line its own question carries: by type, then by key. */
export const SPEC_HINTS_BY_TYPE: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  hotelApartment: {
    rooms: "الغرف المغلقة داخل الوحدة، دون دورات المياه والممرات",
  },
  office: {
    rooms: "الغرف المغلقة داخل الوحدة، دون دورات المياه والممرات",
    bathrooms: "كل دورات المياه في المكان، الكاملة منها والصغيرة",
  },
  clinic: {
    rooms: "الغرف المغلقة داخل الوحدة، دون دورات المياه والممرات",
  },
  workerHousing: {
    rooms: "غرف النوم في السكن كله",
    bathrooms: "كل دورات المياه في المكان، الكاملة منها والصغيرة",
    capacity: "كم سريرًا في السكن كله",
  },
  studio: {
    bathrooms: "كل دورات المياه في المكان، الكاملة منها والصغيرة",
  },
  camp: {
    bathrooms: "كل دورات المياه في المكان، الكاملة منها والصغيرة",
  },
  floor: {
    floorNumber: "اكتب 0 للدور الأرضي — والعلوي هو آخر دور في المبنى",
  },
  commercialBuilding: {
    separateMeter: "لكل وحدة في المبنى عداد كهرباء خاص بها",
  },
  tower: {
    separateMeter: "لكل وحدة في المبنى عداد كهرباء خاص بها",
  },
  residentialBuilding: {
    separateMeter: "لكل شقة في المبنى عداد كهرباء خاص بها",
    apartmentsCount: "عدد الشقق في المبنى كله",
  },
  room: {
    allowedOccupants: "عوائل، أو عزّاب، أو عازبات",
  },
  bedSpace: {
    allowedOccupants: "سكن للعزّاب أو للعازبات",
    residentsCount: "كل من يسكن الشقة أو البيت، في كل الغرف",
    privateBathroom: "دورة مياه داخل الغرفة يشاركها من فيها فقط",
  },
  traditionalHouse: {
    garden: "ساحة مكشوفة داخل سور البيت",
  },
  mall: {
    unitsCount: "عدد المحلات في المركز كله",
  },
  school: {
    playground: "فناء أو ملعب للطلاب داخل المبنى",
  },
  shed: {
    power: "تتوفر كهرباء في الموقع",
  },
  rooftop: {
    power: "تتوفر كهرباء في الموقع",
    permittedActivity: "ما يُسمح باستخدام السطح فيه — مثال: أبراج اتصالات، جلسات",
  },
  parking: {
    covered: "للموقف مظلة أو سقف",
  },
};

/** `PropertyTypeSpec.description`: what each type is, drawn under the type chips once it is picked. */
export const TYPE_DESCRIPTIONS: Readonly<Record<string, string>> = {
  apartment: "وحدة سكنية داخل عمارة، تشاركها المدخل مع غيرها",
  floor: "دور كامل في فيلا أو مبنى، غالبًا بمدخل خاص",
  villa: "بيت مستقل على أرضه، بدور أو أكثر",
  duplex: "وحدة سكنية بدورين يصل بينهما درج داخلي",
  townhouse: "بيت متلاصق مع جيرانه في صف واحد، غالبًا بدورين وحوش صغير",
  traditionalHouse: "بيت قديم الطراز، غالبًا بحوش ومجالس",
  palace: "فيلا كبيرة بمساحات ومرافق واسعة",
  residentialBuilding: "مبنى كامل من الشقق السكنية",
  annex: "وحدة صغيرة على السطح أو في الحوش",
  studio: "غرفة واحدة مع دورة مياه ومطبخ صغير",
  room: "غرفة كاملة لمستأجر داخل شقة أو بيت — لسرير في غرفة مشتركة اختر «سرير في سكن مشترك»",
  bedSpace: "سرير في غرفة يتقاسمها أكثر من شخص",
  hotelApartment: "شقة مفروشة بخدمات فندقية، غالبًا للإيجار اليومي",
  compound: "وحدات سكنية داخل سور واحد بمرافق مشتركة",
  workerHousing: "مبنى مجهز لسكن العمال بغرف وأسرّة ومرافق مشتركة",
  restHouse: "مكان للجلسات والمناسبات بمسبح أو ملاعب، غالبًا يؤجر باليوم",
  chalet: "وحدة ترفيهية للعائلات، غالبًا بمسبح أو على البحر",
  camp: "موقع خيام أو بيوت شعر موسمي في البر",
  farm: "أرض زراعية عاملة بآبار أو نخيل أو أشجار",
  shop: "وحدة تجارية بواجهة على شارع أو داخل مركز",
  showroom: "مساحة عرض تجارية بواجهة واسعة",
  office: "وحدة مكتبية في مبنى تجاري أو مركز أعمال",
  mall: "مركز تسوق كامل بمحلاته",
  commercialBuilding: "مبنى كامل من المكاتب أو المحلات",
  tower: "مبنى تجاري متعدد الأدوار",
  hotel: "فندق كامل بغرفه ومرافقه",
  restaurant: "مكان مجهز لمطعم أو مقهى",
  weddingHall: "قاعة للأفراح والمناسبات",
  gasStation: "محطة وقود بأرضها ومرافقها",
  gym: "صالة مجهزة للتمارين الرياضية",
  clinic: "عيادة أو مجمع طبي مجهز",
  school: "مبنى مدرسة أو حضانة",
  warehouse: "مبنى للتخزين والتوزيع",
  workshop: "مكان للصيانة أو التصنيع الخفيف",
  factory: "منشأة صناعية بمكائنها أو مجهزة لها",
  storageUnit: "مخزن صغير للأغراض أو البضائع",
  shed: "مساحة مسقوفة أو مسوّرة للمواشي أو المعدات",
  residentialLand: "أرض مخصصة للبناء السكني",
  commercialLand: "أرض مخصصة للنشاط التجاري",
  mixedUseLand: "أرض يُسمح فيها بالبناء السكني والتجاري معًا",
  industrialLand: "أرض في منطقة صناعية",
  agriculturalLand: "أرض للزراعة بصك زراعي",
  landBlock: "مجموعة قطع أراضٍ أو مخطط كامل",
  parking: "موقف سيارات أو كراج",
  rooftop: "سطح مبنى يؤجر لاستخدام محدد",
  adSpace: "مساحة للوحة إعلانية على مبنى أو أرض",
  offPlanProject: "مشروع عقاري يباع قبل اكتمال بنائه",
  shellStructure: "مبنى اكتمل هيكله الإنشائي دون تشطيب",
};

/** Every offer's lines (`PropertyOfferType.hint`, `.priceHint`, `.extraLicenceHint`). */
export const OFFER_HINTS: Readonly<Record<string, OfferHints>> = {
  sale: {
    hint: "بيع العقار كاملًا لمالك جديد",
    priceHint: "السعر الإجمالي المطلوب للعقار",
  },
  offPlanSale: {
    hint: "بيع وحدة قبل اكتمال بنائها — يلزم ترخيص وافي",
    priceHint: "سعر الوحدة كما في عقد البيع على الخارطة",
    extraLicenceHint: "يصدر من برنامج وافي للبيع على الخارطة — يرى الزائر شارة «مرخّص من وافي» لا الرقم",
  },
  auction: {
    hint: "يُباع العقار بالمزاد — السعر هو سعر الافتتاح",
    priceHint: "سعر افتتاح المزاد",
  },
  yearlyRent: {
    hint: "عقد إيجار سنوي — السعر قيمة السنة كاملة",
    priceHint: "قيمة الإيجار للسنة كاملة",
  },
  monthlyRent: {
    hint: "إيجار بالشهر — السعر قيمة الشهر الواحد",
    priceHint: "قيمة الإيجار للشهر الواحد",
  },
  dailyRent: {
    hint: "إيجار بالليلة — يلزم ترخيص مرفق ضيافة من وزارة السياحة",
    priceHint: "سعر الليلة الواحدة",
    extraLicenceHint: "يصدر من وزارة السياحة لكل وحدة تؤجر باليوم — يرى الزائر شارة «مرخّص من وزارة السياحة» لا الرقم",
  },
  investment: {
    hint: "تأجير طويل لمستثمر يشغّل العقار بنفسه — السعر سنوي",
    priceHint: "قيمة الإيجار السنوية التي يدفعها المستثمر",
  },
  keyMoney: {
    hint: "تتنازل عن محل مستأجر بتجهيزاته، ويكمل المشتري عقد الإيجار",
    priceHint: "مبلغ التقبيل وحده، دون الإيجار",
  },
  wantedBuy: {
    hint: "تصف عقارًا تبحث عن شرائه",
    priceHint: "الميزانية التي تبحث في حدودها",
  },
  wantedRent: {
    hint: "تصف عقارًا تبحث عن استئجاره",
    priceHint: "الإيجار الذي تبحث في حدوده",
  },
  partnership: {
    hint: "تبحث عن شريك في العقار أو في مشروعه",
    priceHint: "السعر الإجمالي المطلوب للعقار",
  },
};

/** The lines under the form's own fields, as property_form_page.dart's `_label(text, hint)` draws them. */
export const FORM_HINTS = {
  group: "اختر المجموعة ثم النوع بالضبط — الأسئلة التالية تتغير حسبه",
  type: "اختر أقرب نوع لعقارك",
  offer: "كيف تعرض العقار",
  /** Under «السعر قابل للتفاوض», beside its switch. */
  negotiable: "يرى المهتم أن السعر قابل للنقاش",
  title: "سطر واحد يظهر على البطاقة: النوع، أهم ميزة، الحي",
  description: "حالة العقار، أهم ما يميزه، وما حوله من خدمات",
  role: "يشترط النظام تحديد صفة المعلن في كل إعلان عقاري",
  fal: "رخصة الوسيط العقاري من الهيئة العامة للعقار",
  disputes: "يشترط النظام الإفصاح عن النزاعات والحقوق المرتبطة بالعقار",
} as const;

/** The line under a question of `typeKey`'s form; undefined for a question the catalogue does not hold. */
export function specHint(typeKey: string, fieldKey: string): string | undefined {
  const byType = own(SPEC_HINTS_BY_TYPE, typeKey);
  return (byType && own(byType, fieldKey)) ?? own(SPEC_HINTS, fieldKey);
}

/** What the picked type is; "" for a type with none, under which the form draws no line (the app's `isNotEmpty`). */
export function typeDescription(typeKey: string): string {
  return own(TYPE_DESCRIPTIONS, typeKey) ?? "";
}

/** The line under the offer chips: none on «مطلوب», whose own box below says the same and more. */
export function offerLine(offerKey: string, wanted: boolean): string | null {
  if (wanted) return null;
  return own(OFFER_HINTS, offerKey)?.hint ?? null;
}

/**
 * The line under the price (`_priceHint`): what the amount is under the chosen offer — a bed's own price for a bed space,
 * whatever the offer — and that an empty one reads «على السوم».
 */
export function priceHint(typeKey: string, offerKey: string): string {
  const what = typeKey === "bedSpace" ? "سعر السرير الواحد" : (own(OFFER_HINTS, offerKey)?.priceHint ?? "السعر المطلوب");
  return `${what} — اتركه فارغًا ليظهر «على السوم»`;
}

/** The line under the offer's extra licence (a daily rent's tourism licence, an off-plan sale's Wafi one). */
export function extraLicenceHint(offerKey: string): string | undefined {
  return own(OFFER_HINTS, offerKey)?.extraLicenceHint;
}
