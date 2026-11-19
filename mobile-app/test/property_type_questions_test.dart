// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What each property type is asked (owner, 19 Nov 2026: «based on the picked types in the first stepper the details
// we ask should be precisely details that are only related to this type … if I picked a bed space we should not ask
// for area otherwise we should ask about the number of roommates and the apartment area»).
//
// THE TABLE BELOW IS WRITTEN BY HAND from .git/mokawlon-2a/pfields/PLAN-property-fields.md §4, the plan the owner
// said «go n start» on, with D1–D3 answered «do your recommentaion». It is never built from the catalogue: a test
// whose expectation is read off the code it checks passes whatever the code says. A type that gains or loses a
// question reds here, and the fix is a decision (the plan first, then this table), not a copy of the new output.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/properties/property_schema.dart';

/// One type: the offer the row is read under, the area question («*» = required, '' = none asked), and the questions
/// in the form's order («*» = required). The first offer of the type, or «للبيع» where the type has it first.
typedef _Row = ({PropertyOfferType offer, String area, String asked});

const PropertyOfferType _sale = PropertyOfferType.sale;

// The villa's list, which قصر shares; دوبلكس drops floors, basement and internal stairs; تاون هاوس drops the pool
// (and its heating) and the basement.
const String _villa = 'floors rooms* majlis livingRooms bathrooms* kitchens builtArea annexesCount maidRoom driverRoom '
    'pool heatedPool garden basement internalStairs elevator parkingCount finishing buildingPermit streetsCount '
    'streetWidth facing furnished aircon condition* ageYears utilities';
const String _restHouse = 'capacity bedrooms majlis bathrooms* twoSections pool heatedPool playground sittingAreas '
    'kitchens parkingCount aircon allowedOccupants weekendPrice holidayPrice condition* ageYears deposit';
const String _building = 'floors* officesCount shopsCount apartmentsCount elevatorsCount parkingCount separateMeter '
    'builtArea streetsCount streetWidth facing finishing annualIncome occupancyRate condition* ageYears utilities';
const String _land = 'facing streetWidth streetsCount planNumber parcelNumber northLength southLength eastLength '
    'westLength levelled walled approvedPlan buildRatio allowedFloors deedType utilities';

const Map<String, _Row> _table = <String, _Row>{
  // سكني
  'apartment': (offer: _sale, area: 'مساحة الشقة', asked: 'rooms* livingRooms bathrooms* kitchenInstalled floorNumber* '
      'elevator parkingCount furnished aircon balcony maidRoom roofRights separateMeter facing condition* ageYears'),
  'floor': (offer: _sale, area: 'مساحة الدور', asked: 'floorNumber* rooms* majlis livingRooms bathrooms* kitchenInstalled '
      'privateEntrance parkingCount maidRoom driverRoom roofRights elevator furnished aircon separateMeter facing '
      'condition* ageYears'),
  'villa': (offer: _sale, area: 'مساحة الأرض', asked: _villa),
  'duplex': (offer: _sale, area: 'مساحة الأرض', asked: 'rooms* majlis livingRooms bathrooms* kitchens builtArea '
      'annexesCount maidRoom driverRoom pool heatedPool garden elevator parkingCount finishing buildingPermit '
      'streetsCount streetWidth facing furnished aircon condition* ageYears utilities'),
  'townhouse': (offer: _sale, area: 'مساحة الأرض', asked: 'floors rooms* majlis livingRooms bathrooms* kitchens '
      'builtArea annexesCount maidRoom driverRoom garden internalStairs elevator parkingCount finishing buildingPermit '
      'streetsCount streetWidth facing furnished aircon condition* ageYears utilities'),
  'traditionalHouse': (offer: _sale, area: 'مساحة الأرض', asked: 'floors rooms* majlis livingRooms bathrooms* kitchens '
      'garden annexesCount streetsCount streetWidth facing condition* ageYears utilities'),
  'palace': (offer: _sale, area: 'مساحة الأرض', asked: _villa),
  'residentialBuilding': (offer: _sale, area: 'مساحة الأرض', asked: 'floors* apartmentsCount* shopsCount elevatorsCount '
      'parkingCount separateMeter builtArea streetsCount streetWidth facing finishing annualIncome occupancyRate '
      'condition* ageYears utilities'),
  'annex': (offer: _sale, area: 'مساحة الملحق', asked: 'rooms* bathrooms* kitchenInstalled privateEntrance roofRights '
      'elevator furnished aircon separateMeter condition* ageYears'),
  'studio': (offer: _sale, area: 'مساحة الاستوديو', asked: 'bathrooms kitchenInstalled floorNumber elevator '
      'privateEntrance furnished aircon balcony separateMeter condition* ageYears'),
  'room': (offer: PropertyOfferType.yearlyRent, area: 'مساحة الغرفة', asked: 'allowedOccupants* residentsCount '
      'privateBathroom privateEntrance kitchenAccess furnished aircon internet mealsIncluded paymentSchedule deposit '
      'billsIncluded availableFrom'),
  // The owner's own example: no area of the bed; how many share the room, and the whole home's area.
  'bedSpace': (offer: PropertyOfferType.monthlyRent, area: '', asked: 'allowedOccupants* bedsInRoom* residentKind '
      'residentsCount homeArea privateBathroom kitchenAccess mealsIncluded internet aircon deposit billsIncluded '
      'availableFrom minimumTermMonths'),
  'hotelApartment': (offer: PropertyOfferType.dailyRent, area: 'مساحة الشقة', asked: 'rooms* bathrooms* floorNumber '
      'elevator parkingCount aircon reception housekeeping weekendPrice holidayPrice condition* ageYears deposit'),
  'compound': (offer: _sale, area: 'مساحة الأرض', asked: 'unitsCount* unitTypes amenities builtArea annualIncome '
      'occupancyRate condition* ageYears'),
  // `rooms`, as every type but the hotel states its rooms (migration 0209: the board counts `rooms`).
  'workerHousing': (offer: PropertyOfferType.yearlyRent, area: 'مساحة السكن', asked: 'capacity* rooms bathrooms '
      'kitchens aircon municipalLicense condition* ageYears paymentSchedule deposit billsIncluded availableFrom'),
  // ترفيهي وموسمي
  'restHouse': (offer: PropertyOfferType.dailyRent, area: 'مساحة الاستراحة', asked: _restHouse),
  'chalet': (offer: PropertyOfferType.dailyRent, area: 'مساحة الشاليه', asked: _restHouse),
  'camp': (offer: PropertyOfferType.dailyRent, area: 'مساحة الموقع', asked: 'capacity tentsCount power water bathrooms '
      'sittingAreas allowedOccupants weekendPrice holidayPrice deposit'),
  'farm': (offer: PropertyOfferType.dailyRent, area: 'مساحة المزرعة*', asked: 'plantedArea well wellLicense pump '
      'palmsCount treesCount power housing walled barns deedType weekendPrice deposit'),
  // تجاري
  'shop': (offer: _sale, area: 'مساحة المحل', asked: 'frontageWidth streetWidth ceilingHeight mezzanine locationKind '
      'permittedActivity hasBathroom hasStorage municipalLicense aircon condition ageYears'),
  'showroom': (offer: _sale, area: 'مساحة المعرض', asked: 'frontageWidth ceilingHeight mezzanine permittedActivity '
      'hasBathroom hasStorage parkingCount aircon streetWidth condition ageYears'),
  'office': (offer: _sale, area: 'مساحة المكتب', asked: 'floorNumber rooms bathrooms furnished elevator parkingCount '
      'sharedServices businessCenter aircon condition ageYears'),
  'mall': (offer: _sale, area: 'مساحة الأرض', asked: 'unitsCount* leasableArea floors parkingCount elevatorsCount '
      'anchorTenants annualIncome occupancyRate condition ageYears'),
  'commercialBuilding': (offer: _sale, area: 'مساحة الأرض', asked: _building),
  'tower': (offer: _sale, area: 'مساحة الأرض', asked: _building),
  'hotel': (offer: _sale, area: 'مساحة الأرض', asked: 'roomsCount* starRating tourismLicense floors elevatorsCount '
      'parkingCount restaurant annualIncome occupancyRate condition ageYears'),
  'restaurant': (offer: _sale, area: 'مساحة المطعم', asked: 'capacity frontageWidth equippedKitchen outdoorSeating '
      'municipalLicense hasStorage parkingCount aircon condition ageYears'),
  'weddingHall': (offer: _sale, area: 'مساحة القاعة', asked: 'capacity hallsCount twoSections equippedKitchen '
      'parkingCount municipalLicense aircon condition ageYears'),
  'gasStation': (offer: _sale, area: 'مساحة الأرض', asked: 'pumpsCount hasStore hasWorkshop streetsCount '
      'operatingCompany annualIncome'),
  'gym': (offer: _sale, area: 'مساحة الصالة', asked: 'capacity bathrooms* equipped sauna parkingCount aircon condition '
      'ageYears'),
  'clinic': (offer: _sale, area: 'مساحة العيادة', asked: 'rooms* bathrooms* floorNumber* elevator parkingCount '
      'healthLicense reception aircon condition ageYears'),
  'school': (offer: _sale, area: 'مساحة الأرض', asked: 'classroomsCount capacity floors* playground educationLicense '
      'parkingCount aircon condition ageYears'),
  // صناعي ولوجستي
  'warehouse': (offer: _sale, area: 'مساحة المستودع*', asked: 'ceilingHeight doorsCount floorType loadingYard '
      'officeAnnex threePhasePower powerCapacity coldStorage highwayDistance ageYears'),
  'workshop': (offer: _sale, area: 'مساحة الورشة', asked: 'ceilingHeight doorsCount floorType threePhasePower '
      'powerCapacity officeAnnex ageYears'),
  'factory': (offer: _sale, area: 'مساحة المصنع*', asked: 'ceilingHeight doorsCount floorType loadingYard officeAnnex '
      'threePhasePower powerCapacity coldStorage industrialLicense highwayDistance ageYears'),
  'storageUnit': (offer: _sale, area: 'مساحة المخزن', asked: 'ceilingHeight groundFloor ventilated separateMeter ageYears'),
  'shed': (offer: _sale, area: 'مساحة الحظيرة', asked: 'ceilingHeight covered walled water power ageYears'),
  // أراضٍ: the area is required on every one.
  'residentialLand': (offer: _sale, area: 'مساحة الأرض*', asked: _land),
  'commercialLand': (offer: _sale, area: 'مساحة الأرض*', asked: _land),
  'mixedUseLand': (offer: _sale, area: 'مساحة الأرض*', asked: _land),
  'industrialLand': (offer: _sale, area: 'مساحة الأرض*', asked: _land),
  'agriculturalLand': (offer: _sale, area: 'مساحة الأرض*', asked: 'facing streetWidth streetsCount planNumber '
      'parcelNumber northLength southLength eastLength westLength levelled walled well deedType utilities'),
  'landBlock': (offer: _sale, area: 'المساحة الإجمالية*', asked: 'parcelsCount* planNumber approvedPlan servicesReady '
      'streetsCount'),
  // مواقف ومساحات: a bay and a board have no area worth asking.
  'parking': (offer: _sale, area: '', asked: 'carsCount* covered entranceHeight guarded'),
  'rooftop': (offer: _sale, area: 'مساحة السطح', asked: 'permittedActivity power water privateEntrance'),
  'adSpace': (offer: _sale, area: '', asked: 'boardWidth boardHeight lit trafficNotes'),
  // قيد الإنشاء
  'offPlanProject': (offer: PropertyOfferType.offPlanSale, area: 'مساحة المشروع', asked: 'developer* unitsCount '
      'unitTypes deliveryDate paymentPlan'),
  'shellStructure': (offer: _sale, area: 'مساحة الأرض', asked: 'builtArea completionRatio completedFloors floors '
      'buildingPermit streetsCount facing'),
};

PropertyTypeSpec _type(String key) => kPropertyTypes[key]!;

/// The keys [spec] is asked under [offer], every follow-up included, as the table writes them.
Set<String> _keys(String type, PropertyOfferType offer) =>
    <String>{for (final SpecField f in fieldsFor(_type(type), offer)) f.key};

/// What [offer] asks [type] beyond, and short of, [base].
({Set<String> plus, Set<String> minus}) _against(String type, PropertyOfferType offer, PropertyOfferType base) {
  final Set<String> now = _keys(type, offer);
  final Set<String> was = _keys(type, base);
  return (plus: now.difference(was), minus: was.difference(now));
}

void main() {
  group('each type is asked exactly the questions the plan gives it', () {
    test('the table names every type, and only them: 45, and since D2 تاون هاوس, سكن عمال, أرض سكنية تجارية', () {
      expect(_table.keys.toSet(), kPropertyTypes.keys.toSet());
      expect(_table, hasLength(48));
    });

    for (final MapEntry<String, _Row> row in _table.entries) {
      test('${row.key} under ${row.value.offer.name}: its questions, in order, required as written', () {
        final PropertyTypeSpec spec = _type(row.key);
        expect(spec.offerTypes, contains(row.value.offer), reason: 'the row is read under an offer the type has');
        final List<String> asked = <String>[
          for (final SpecField f in fieldsFor(spec, row.value.offer)) '${f.key}${f.required ? '*' : ''}',
        ];
        expect(asked.join(' '), row.value.asked);
      });

      test('${row.key}: the area question', () {
        final AreaQuestion? area = _type(row.key).area;
        final String want = row.value.area;
        if (want.isEmpty) {
          expect(area, isNull, reason: '${row.key} is asked no area');
        } else {
          expect(area, isNotNull);
          expect(area!.label, want.replaceAll('*', ''));
          expect(area.required, want.endsWith('*'));
          expect(area.hint.trim(), isNotEmpty);
        }
      });
    }

    test('no shared block is added blindly: the built and common blocks are empty (plan §2.2)', () {
      expect(kBuiltFields, isEmpty);
      expect(kCommonFields, isEmpty);
    });
  });

  group('the offer decides some questions', () {
    test('the rent block, an apartment: each rent offer asks what fits it, and no other offer asks any', () {
      const PropertyOfferType base = PropertyOfferType.sale;
      final Map<PropertyOfferType, Set<String>> adds = <PropertyOfferType, Set<String>>{
        PropertyOfferType.yearlyRent: <String>{'allowedOccupants', 'paymentSchedule', 'deposit', 'billsIncluded', 'availableFrom'},
        PropertyOfferType.monthlyRent: <String>{'allowedOccupants', 'deposit', 'billsIncluded', 'availableFrom', 'minimumTermMonths'},
        PropertyOfferType.dailyRent: <String>{'allowedOccupants', 'deposit'},
        PropertyOfferType.investment: <String>{'paymentSchedule'},
        PropertyOfferType.auction: <String>{},
        PropertyOfferType.partnership: <String>{},
        PropertyOfferType.wantedBuy: <String>{},
        PropertyOfferType.wantedRent: <String>{},
      };
      expect(adds.keys.toSet(), _type('apartment').offerTypes.toSet()..remove(base), reason: 'every offer is decided');
      adds.forEach((PropertyOfferType offer, Set<String> plus) {
        final ({Set<String> plus, Set<String> minus}) d = _against('apartment', offer, base);
        expect(d.plus, plus, reason: offer.name);
        expect(d.minus, isEmpty, reason: offer.name);
      });
    });

    test('a yearly lease is not paid by the day: «يومية» is kept for stored answers and offered no more', () {
      final SpecField payments = fieldsFor(_type('apartment'), PropertyOfferType.yearlyRent)
          .firstWhere((SpecField f) => f.key == 'paymentSchedule');
      expect(payments.options, contains('يومية'));
      expect(payments.retired, <String>['يومية']);
    });

    test('a night\'s weekend and holiday prices: under the daily rent only, and a farm states no holiday price', () {
      for (final String type in <String>['restHouse', 'chalet', 'camp', 'hotelApartment', 'farm']) {
        for (final PropertyOfferType offer in _type(type).offerTypes) {
          final Set<String> keys = _keys(type, offer);
          final bool daily = offer == PropertyOfferType.dailyRent;
          expect(keys.contains('weekendPrice'), daily, reason: '$type under ${offer.name}');
          expect(keys.contains('holidayPrice'), daily && type != 'farm', reason: '$type under ${offer.name}');
        }
      }
    });

    test('a تقبيل asks the lease taken over, of the eight premises the plan names, and asks no rent block', () {
      const Set<String> premises = <String>{
        'shop', 'showroom', 'restaurant', 'office', 'gym', 'clinic', 'weddingHall', 'workshop',
      };
      const Set<String> block = <String>{'currentLeaseEnd', 'currentRent', 'includesFixtures'};
      const Set<String> rent = <String>{'paymentSchedule', 'deposit', 'billsIncluded', 'availableFrom', 'minimumTermMonths'};
      int offering = 0;
      kPropertyTypes.forEach((String key, PropertyTypeSpec spec) {
        for (final PropertyOfferType offer in spec.offerTypes) {
          final Set<String> keys = _keys(key, offer);
          final bool keyMoney = offer == PropertyOfferType.keyMoney;
          if (keyMoney) offering++;
          expect(keys.intersection(block).length, keyMoney && premises.contains(key) ? 3 : 0,
              reason: '$key under ${offer.name}');
          if (keyMoney) expect(keys.intersection(rent), isEmpty, reason: '$key: a تقبيل is not a new lease');
        }
      });
      expect(offering, greaterThan(premises.length), reason: 'types that offer تقبيل without the block exist too');
    });

    test('the income a building brings: asked when it changes hands, never of a tenant or a seeker', () {
      final Map<PropertyOfferType, bool> asks = <PropertyOfferType, bool>{
        PropertyOfferType.sale: true,
        PropertyOfferType.auction: true,
        PropertyOfferType.investment: true,
        PropertyOfferType.partnership: true,
        PropertyOfferType.yearlyRent: false,
        PropertyOfferType.monthlyRent: false,
        PropertyOfferType.keyMoney: false,
        PropertyOfferType.wantedBuy: false,
        PropertyOfferType.wantedRent: false,
      };
      expect(asks.keys.toSet(), _type('residentialBuilding').offerTypes.toSet(), reason: 'every offer is decided');
      asks.forEach((PropertyOfferType offer, bool want) {
        final Set<String> keys = _keys('residentialBuilding', offer);
        expect(keys.contains('annualIncome'), want, reason: offer.name);
        expect(keys.contains('occupancyRate'), want, reason: offer.name);
      });
    });

    test('«الفئة: عوائل / عزّاب / الجميع» on the homes let to a household (D3), under the rent offers only', () {
      const Set<String> homes = <String>{
        'apartment', 'floor', 'villa', 'duplex', 'townhouse', 'traditionalHouse', 'palace', 'annex', 'studio',
        'restHouse', 'chalet', 'camp',
      };
      const Set<PropertyOfferType> lets = <PropertyOfferType>{
        PropertyOfferType.yearlyRent, PropertyOfferType.monthlyRent, PropertyOfferType.dailyRent,
      };
      kPropertyTypes.forEach((String key, PropertyTypeSpec spec) {
        if (key == 'room' || key == 'bedSpace') return; // Their own question, below.
        for (final PropertyOfferType offer in spec.offerTypes) {
          final List<SpecField> occ =
              fieldsFor(spec, offer).where((SpecField f) => f.key == 'allowedOccupants').toList();
          expect(occ.length, homes.contains(key) && lets.contains(offer) ? 1 : 0, reason: '$key under ${offer.name}');
          for (final SpecField f in occ) {
            expect(f.label, 'الفئة');
            expect(f.options, <String>['عوائل', 'عزّاب', 'الجميع']);
            expect(f.required, isFalse, reason: key);
          }
        }
      });
    });

    test('a room and a bed say who lives there: «السكن مخصص لـ», required, «الجميع» (and for a bed «عوائل») retired', () {
      final Map<String, List<String>> retired = <String, List<String>>{
        'room': <String>['الجميع'],
        'bedSpace': <String>['عوائل', 'الجميع'],
      };
      retired.forEach((String type, List<String> gone) {
        for (final PropertyOfferType offer in _type(type).offerTypes) {
          final SpecField f = fieldsFor(_type(type), offer).firstWhere((SpecField f) => f.key == 'allowedOccupants');
          expect(f.label, 'السكن مخصص لـ');
          expect(f.required, isTrue);
          expect(f.retired, gone, reason: type);
          expect(f.options.toSet().containsAll(gone), isTrue, reason: 'a retired option stays an option');
        }
      });
    });
  });

  group('a follow-up question waits on its parent\'s «نعم»', () {
    List<String> asked(String type, PropertyOfferType offer, Map<String, dynamic> answers) =>
        <String>[for (final SpecField f in askedFields(_type(type), offer, answers)) f.key];

    test('مسبح مدفأ after مسبح; رقم رخصة البئر and the pump after بئر', () {
      expect(asked('villa', PropertyOfferType.sale, <String, dynamic>{}), isNot(contains('heatedPool')));
      expect(asked('villa', PropertyOfferType.sale, <String, dynamic>{'pool': false}), isNot(contains('heatedPool')));
      expect(asked('villa', PropertyOfferType.sale, <String, dynamic>{'pool': true}), contains('heatedPool'));
      expect(asked('farm', PropertyOfferType.sale, <String, dynamic>{'well': false}),
          allOf(isNot(contains('wellLicense')), isNot(contains('pump'))));
      expect(asked('farm', PropertyOfferType.sale, <String, dynamic>{'well': true}),
          allOf(contains('wellLicense'), contains('pump')));
      // A «نعم» that is not true (a string, a number) opens nothing.
      expect(asked('villa', PropertyOfferType.sale, <String, dynamic>{'pool': 'نعم'}), isNot(contains('heatedPool')));
    });

    test('a parent this offer does not ask opens nothing, however it was answered before', () {
      const PropertyTypeSpec made = PropertyTypeSpec(
        key: 'made', label: 'نوع للاختبار', group: PropertyGroup.residential, area: null,
        fields: <SpecField>[
          SpecField(key: 'parent', label: 'سؤال', kind: SpecKind.boolean, hint: 'x', offers: <String>['sale']),
          SpecField(key: 'child', label: 'تابع', kind: SpecKind.boolean, hint: 'x', whenTrue: 'parent'),
        ],
      );
      final Map<String, dynamic> stale = <String, dynamic>{'parent': true, 'child': true};
      expect(<String>[for (final SpecField f in askedFields(made, PropertyOfferType.sale, stale)) f.key],
          <String>['parent', 'child'], reason: 'CONTROL: under the offer that asks the parent');
      // An auction: an offer with no rent block, so nothing else is asked either.
      expect(askedFields(made, PropertyOfferType.auction, stale), isEmpty);
      expect(askedAnswers(made, PropertyOfferType.auction, stale), isEmpty);
    });

    test('every follow-up names a yes/no question its type asks before it, under every offer', () {
      int followUps = 0;
      kPropertyTypes.forEach((String key, PropertyTypeSpec spec) {
        for (final PropertyOfferType offer in spec.offerTypes) {
          final List<SpecField> all = fieldsFor(spec, offer);
          for (int i = 0; i < all.length; i++) {
            final String? parent = all[i].whenTrue;
            if (parent == null) continue;
            followUps++;
            final int at = all.indexWhere((SpecField f) => f.key == parent);
            expect(at, inInclusiveRange(0, i - 1), reason: '$key/${all[i].key} under ${offer.name}: «$parent» before it');
            expect(all[at].kind, SpecKind.boolean, reason: '$key/$parent');
          }
        }
      });
      expect(followUps, greaterThan(0), reason: 'the walk found the follow-ups it checks');
    });
  });

  group('every question can be asked, and says when', () {
    test('every offer a question names is an offer, of its own type', () {
      final Set<String> offers = <String>{for (final PropertyOfferType o in PropertyOfferType.values) o.name};
      kPropertyTypes.forEach((String key, PropertyTypeSpec spec) {
        final Set<String> own = <String>{for (final PropertyOfferType o in spec.offerTypes) o.name};
        for (final SpecField f in <SpecField>[...spec.fields, ...kRentFields]) {
          for (final String o in f.offers ?? const <String>[]) {
            expect(offers, contains(o), reason: '$key/${f.key}: «$o» is no offer');
          }
          if (spec.fields.contains(f) && f.offers != null) {
            expect(own.intersection(f.offers!.toSet()), isNotEmpty, reason: '$key/${f.key} is asked under no offer of $key');
          }
        }
      });
    });

    test('every retired option is one of its question\'s options', () {
      kPropertyTypes.forEach((String key, PropertyTypeSpec spec) {
        for (final SpecField f in <SpecField>[...spec.fields, ...kRentFields]) {
          expect(f.options.toSet().containsAll(f.retired), isTrue, reason: '$key/${f.key}');
        }
      });
    });
  });

  group('a «مطلوب» ad describes a need', () {
    test('it is asked no deed or licence numbers, no borders and no income', () {
      final Map<String, Set<String>> cut = <String, Set<String>>{
        'villa': <String>{'buildingPermit'},
        'residentialLand': <String>{'planNumber', 'parcelNumber', 'northLength', 'southLength', 'eastLength', 'westLength'},
        'farm': <String>{'wellLicense'},
        'residentialBuilding': <String>{'annualIncome', 'occupancyRate'},
        'apartment': <String>{},
      };
      cut.forEach((String type, Set<String> minus) {
        final ({Set<String> plus, Set<String> minus}) d = _against(type, PropertyOfferType.wantedBuy, PropertyOfferType.sale);
        expect(d.plus, isEmpty, reason: type);
        expect(d.minus, minus, reason: type);
      });
    });

    test('it requires nothing, where the same type for sale must answer', () {
      for (final String type in <String>['apartment', 'villa', 'residentialBuilding', 'clinic', 'parking']) {
        expect(validateSpecs(_type(type), PropertyOfferType.sale, <String, dynamic>{}), isNotNull,
            reason: 'CONTROL: $type for sale has a required question');
        expect(validateSpecs(_type(type), PropertyOfferType.wantedBuy, <String, dynamic>{}), isNull, reason: type);
      }
      // An answer given is still checked.
      expect(validateSpecs(_type('apartment'), PropertyOfferType.wantedBuy, <String, dynamic>{'rooms': 100000}), isNotNull);
    });
  });

  test('only what was asked is sent: an answer from another offer, or under a «لا», is cut', () {
    final Map<String, dynamic> answers = <String, dynamic>{
      'rooms': 5, 'bathrooms': 4, 'condition': 'جديد', 'pool': false, 'heatedPool': true, 'deposit': 5000,
      'notAQuestion': 'x',
    };
    expect(askedAnswers(_type('villa'), PropertyOfferType.sale, answers),
        <String, dynamic>{'rooms': 5, 'bathrooms': 4, 'condition': 'جديد', 'pool': false});
    expect(askedAnswers(_type('villa'), PropertyOfferType.yearlyRent, <String, dynamic>{...answers, 'pool': true}),
        <String, dynamic>{'rooms': 5, 'bathrooms': 4, 'condition': 'جديد', 'pool': true, 'heatedPool': true, 'deposit': 5000});
  });
}
