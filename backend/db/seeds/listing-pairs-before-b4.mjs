// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The goods catalogue's offer and unit pairs AS THEY STOOD BEFORE THE FORM LEARNED THE FOUR MODES (goods plan B4, 25 Nov 2026): each type's offers and
// units, in the order the reference seed gave them an ordinal, exactly as `listing_type_offers` and `listing_type_units` held them on the shared server
// and in every database seeded before that batch.
//
// WHY IT IS HERE. The app's catalogue (`listing_schema.dart`) now lists what a type is OFFERED: «للبيع», «للإيجار» and «مطلوب» (goods plan §2.2), never
// `clearance`, `exchange`, or one of the four old rents, and never the two time words as a sale unit. But a phone built before that batch still publishes
// them, and every row written under them keeps its foreign key to the pair (plan review-1, b1, b7; PLAN.md §7.8): so a pair the app stopped offering is
// NOT removed, anywhere, until the contract step (B12) marks it `retired`. `gen-seeds.mjs` therefore writes every pair listed here, with the ordinal it
// had, and ADDS the pairs the app's catalogue now lists, each after them (the ordinal migration 0517 gave `rent` is the same number: the next one).
// A seed regenerated from this file and the Dart only ever ADDS rows to a database that already holds the old seed, and changes none.
//
// FROZEN. It is a record of a past state, not a second catalogue: nothing reads it but the generator, and nobody edits it. B12 reads it to know which
// pairs the app dropped.

export const PAIRS_BEFORE_B4 = {
  cement: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['كيس', 'طبلية', 'طن', 'وحدة'],
  },
  readyMixConcrete: {
    offers: ['sale', 'wantedBuy'],
    units: ['متر مكعب', 'وحدة'],
  },
  mortarPlaster: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['كيس', 'طبلية', 'طن', 'وحدة'],
  },
  gypsumPowder: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['كيس', 'طبلية', 'طن', 'وحدة'],
  },
  sand: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['متر مكعب', 'طن', 'وجبة نقل', 'وحدة'],
  },
  gravel: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['متر مكعب', 'طن', 'وجبة نقل', 'وحدة'],
  },
  fillSoil: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['متر مكعب', 'طن', 'وجبة نقل', 'وحدة'],
  },
  concreteBlock: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['قطعة', 'طبلية', 'متر مربع', 'وحدة'],
  },
  redBrick: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['قطعة', 'طبلية', 'متر مربع', 'وحدة'],
  },
  precastConcrete: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طبلية', 'متر مربع', 'وحدة'],
  },
  interlockPavers: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['متر مربع', 'كرتون', 'قطعة', 'وحدة'],
  },
  rebar: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['طن', 'قطعة', 'كيلوجرام', 'وحدة'],
  },
  wireMesh: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طبلية', 'متر مربع', 'وحدة'],
  },
  steelSections: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['طن', 'قطعة', 'كيلوجرام', 'وحدة'],
  },
  sandwichPanel: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['متر مربع', 'كرتون', 'قطعة', 'وحدة'],
  },
  aluminiumProfile: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['متر طولي', 'قطعة', 'لفة', 'وحدة'],
  },
  scrapMetal: {
    offers: ['sale', 'wantedBuy'],
    units: ['طن', 'قطعة', 'كيلوجرام', 'وحدة'],
  },
  waterproofing: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['لتر', 'علبة', 'جالون', 'كرتون', 'وحدة'],
  },
  thermalInsulation: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['متر مربع', 'كرتون', 'قطعة', 'وحدة'],
  },
  tileAdhesiveGrout: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['كيس', 'طبلية', 'طن', 'وحدة'],
  },
  ceramicPorcelain: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['متر مربع', 'كرتون', 'قطعة', 'وحدة'],
  },
  marbleGranite: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['متر مربع', 'كرتون', 'قطعة', 'وحدة'],
  },
  cladding: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['متر مربع', 'كرتون', 'قطعة', 'وحدة'],
  },
  timber: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طبلية', 'متر مربع', 'وحدة'],
  },
  gypsumBoard: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['متر مربع', 'كرتون', 'قطعة', 'وحدة'],
  },
  paint: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['لتر', 'علبة', 'جالون', 'كرتون', 'وحدة'],
  },
  kitchenCabinet: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  floorCovering: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['متر مربع', 'كرتون', 'قطعة', 'وحدة'],
  },
  sanitaryWare: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  mixersTaps: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  waterTank: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  waterPump: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  pipesFittings: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['متر طولي', 'قطعة', 'لفة', 'وحدة'],
  },
  valves: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  cablesWires: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['متر طولي', 'قطعة', 'لفة', 'وحدة'],
  },
  distributionBoard: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  lighting: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  airConditioner: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  solarSystem: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  generatorSet: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  doorWood: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  doorSteel: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  window: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['متر مربع', 'كرتون', 'قطعة', 'وحدة'],
  },
  glass: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['متر مربع', 'كرتون', 'قطعة', 'وحدة'],
  },
  excavator: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  wheelLoader: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  backhoeLoader: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  skidSteer: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  bulldozer: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  grader: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  roller: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  crusherScreen: {
    offers: ['monthlyRent', 'weeklyRent', 'withOperator', 'sale', 'wantedRent'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  batchPlant: {
    offers: ['monthlyRent', 'weeklyRent', 'withOperator', 'sale', 'wantedRent'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  mobileCrane: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  towerCrane: {
    offers: ['monthlyRent', 'weeklyRent', 'withOperator', 'sale', 'wantedRent'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  forklift: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  manLift: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  scissorLift: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  telehandler: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  hoistWinch: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  dumpTruck: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  mixerTruck: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  concretePumpTruck: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  waterTanker: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  lowbedTrailer: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  flatbedTruck: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  airCompressor: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  concreteMixer: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  weldingMachine: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  lightingTower: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  dewateringPump: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  portableCabin: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  surveyEquipment: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  scaffoldFrame: {
    offers: ['monthlyRent', 'weeklyRent', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'متر مربع', 'طقم', 'وحدة'],
  },
  steelFormwork: {
    offers: ['monthlyRent', 'weeklyRent', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'متر مربع', 'طقم', 'وحدة'],
  },
  propJack: {
    offers: ['monthlyRent', 'weeklyRent', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'وحدة'],
  },
  powerTool: {
    offers: ['sale', 'dailyRent', 'weeklyRent', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  demolitionHammer: {
    offers: ['sale', 'dailyRent', 'weeklyRent', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  handTool: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  ladder: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  ppe: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  trafficSafety: {
    offers: ['sale', 'dailyRent', 'weeklyRent', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  fireExtinguisher: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  equipmentAttachment: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  tyresWheels: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  filtersOils: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  engineParts: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  hydraulicParts: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  undercarriage: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  constructionChemicals: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['لتر', 'علبة', 'جالون', 'كيس', 'كرتون', 'وحدة'],
  },
  shadesCanopies: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['متر مربع', 'قطعة', 'وحدة'],
  },
  steelStructure: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['متر مربع', 'طن', 'قطعة', 'وحدة'],
  },
  asphaltMix: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['طن', 'متر مكعب', 'وجبة نقل', 'وحدة'],
  },
  acousticInsulation: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['متر مربع', 'كرتون', 'قطعة', 'لفة', 'وحدة'],
  },
  fireproofing: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['لتر', 'كيس', 'متر مربع', 'علبة', 'وحدة'],
  },
  waterHeater: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  electricalConduit: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['متر طولي', 'قطعة', 'لفة', 'كرتون', 'وحدة'],
  },
  curtainWall: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['متر مربع', 'قطعة', 'وحدة'],
  },
  automaticDoor: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'متر مربع', 'وحدة'],
  },
  suspendedCeiling: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['متر مربع', 'كرتون', 'قطعة', 'وحدة'],
  },
  wallCovering: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['لفة', 'متر مربع', 'كرتون', 'وحدة'],
  },
  elevator: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'وحدة'],
  },
  hvacDuct: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['متر مربع', 'متر طولي', 'قطعة', 'وحدة'],
  },
  securitySystem: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  fireSystem: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  pilingRig: {
    offers: ['monthlyRent', 'weeklyRent', 'withOperator', 'sale', 'wantedRent'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  asphaltPlant: {
    offers: ['monthlyRent', 'weeklyRent', 'withOperator', 'sale', 'wantedRent'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  asphaltPaver: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  gantryCrane: {
    offers: ['monthlyRent', 'weeklyRent', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  rebarMachine: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  fuelTanker: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  vacuumTruck: {
    offers: ['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'يوم', 'ساعة', 'وحدة'],
  },
  timberFormwork: {
    offers: ['monthlyRent', 'weeklyRent', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'متر مربع', 'طبلية', 'وحدة'],
  },
  trenchShoring: {
    offers: ['monthlyRent', 'weeklyRent', 'sale', 'wantedRent', 'wantedBuy'],
    units: ['قطعة', 'متر مربع', 'متر طولي', 'وحدة'],
  },
  weldingConsumables: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['كيلوجرام', 'قطعة', 'كرتون', 'علبة', 'وحدة'],
  },
  abrasivesBits: {
    offers: ['sale', 'clearance', 'wantedBuy'],
    units: ['قطعة', 'علبة', 'كرتون', 'طقم', 'وحدة'],
  },
  fallProtection: {
    offers: ['sale', 'dailyRent', 'weeklyRent', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  electricalParts: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  transmissionParts: {
    offers: ['sale', 'clearance', 'exchange', 'wantedBuy'],
    units: ['قطعة', 'طقم', 'كرتون', 'وحدة'],
  },
  otherBinders: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherMetals: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherMasonry: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherAggregates: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherInsulation: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherTiles: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherSanitary: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherElectrical: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherPipes: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherOpenings: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherFinishes: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherWood: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherHeavyEquipment: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherLiftingEquipment: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherSiteEquipment: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherTransport: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherShoring: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherTools: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherSafety: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherSpareParts: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherMiscMaterials: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherMiscEquipment: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherMiscTools: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherMiscSpareParts: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherBuildingSystems: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherPlantEquipment: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
  otherMiscGeneral: {
    offers: ['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent'],
    units: ['قطعة', 'كيس', 'طن', 'كيلوجرام', 'متر مكعب', 'متر مربع', 'متر طولي', 'لوح', 'لفة', 'لتر', 'جالون', 'علبة', 'كرتون', 'طقم', 'طبلية', 'وجبة نقل', 'ساعة', 'يوم', 'وحدة'],
  },
};
