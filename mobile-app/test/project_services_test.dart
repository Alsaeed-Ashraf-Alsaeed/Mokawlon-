// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 20 Nov 2026, on the project form: «every single service should be there … the questions in the next
// steps should be accurately related only to the service picked … below each section or selection … a hint». Each
// group below holds one of the three, by name, so a later edit that loses one fails here.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show isRetiredTrade, jobs, kRetiredTrades;
import 'package:real_state/data/catalogue/spec_field.dart' show isOtherAnswer;
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/data/projects/project_type_search.dart';
import 'package:real_state/data/projects/request_draft_rules.dart';
import 'package:real_state/ui/widgets/service_icons.dart' show serviceIconLabels;

/// The services added on 20 Nov 2026, named here rather than derived, so one that is dropped fails.
const List<String> _added = <String>[
  'demolition', 'painting', 'tiling', 'plastering', 'gypsum', 'flooring', 'wallpaper',
  'plumbing', 'electrical', 'hvac', 'leakDetection', 'drainage', 'waterHeater', 'appliances', 'pumpsTanks',
  'carpentry', 'metalwork', 'aluminumGlass', 'furnitureAssembly', 'curtains', 'satelliteTv', 'cleaning',
  'pestControl', 'poolCare', 'gardenCare',
  'cctv', 'fireSafety', 'networks', 'intercomSmart', 'solar', 'elevators', 'generators', 'gas', 'automaticDoors',
  'coldRooms', 'otherTechnical',
  'siteSupervision', 'interiorDesign', 'surveying', 'soilTesting', 'scaffoldingRental', 'wasteRemoval', 'labourHire',
  'otherProfessional',
];

/// The ones of [_added] retired since, each by the owner, named here: «توفير عمالة» (legal issue 19, 11 Dec 2026: «delete it yes»).
const List<String> _retired = <String>['labourHire'];

/// The questions a construction project asks and a technician's visit never should.
const List<String> _constructionOnly = <String>[
  'hasDrawings', 'decisionMaker', 'accessRoad', 'truckAccess', 'siteStorage', 'permitStatus', 'contractorRequirements',
  'hardDeadline', 'materialsBy',
];

/// Where in a standing building the work is, and how its materials go up.
const List<String> _whereInTheBuilding = <String>['floorLevel', 'hasElevator'];

/// The work is the whole building: new, or its skin.
const List<String> _wholeBuilding = <String>['structure', 'turnkey', 'facade'];

/// Work on open ground.
const List<String> _openGround = <String>['sitework', 'externalWorks', 'sportsFacilities', 'agriWorks', 'waterWorks'];

/// Public and industrial works.
const List<String> _civilWorks = <String>['roads', 'utilities', 'marine', 'industrialWorks'];

/// Every question the catalogue declares, shared blocks and every type's own.
List<SpecField> _everyField() => <SpecField>[
      ...kProjectCommonFields, ...kSiteFields, ...kTimelineFields,
      ...kExecutionFields, ...kSupplyScopeFields, ...kProfessionalFields,
      for (final ProjectTypeSpec t in kProjectTypes.values) ...t.fields,
    ];

void main() {
  group('EVERY SERVICE IS THERE', () {
    test('every service a contractor can offer is reachable: some OFFERED type seeds each trade', () {
      // A trade no offered type seeds is a service a customer can never ask for by name.
      final Set<String> seeded = <String>{
        for (final ProjectTypeSpec t in kProjectTypes.values)
          if (t.offered) ...t.trades,
      };
      for (final String trade in jobs.map((String j) => j.trim())) {
        expect(seeded, contains(trade), reason: '«$trade» is offered by contractors and asked for by no project type');
      }
    });

    test('the services added on 20 Nov 2026 are offered, each in its family, before the catch-all', () {
      for (final String key in _added.where((String k) => !_retired.contains(k))) {
        final ProjectTypeSpec? t = kProjectTypes[key];
        expect(t, isNotNull, reason: '$key is missing');
        expect(t!.offered, isTrue, reason: '$key is not offered');
        expect(offeredTypesInFamily(t.family), contains(t), reason: '$key is not drawn under ${t.family.label}');
      }
      expect(offeredTypesInFamily(ProjectFamily.service).map((ProjectTypeSpec t) => t.label),
          containsAll(<String>['سباكة', 'كهرباء منزلية', 'تكييف وتبريد']),
          reason: 'the owner\'s own example: «خدمات وصيانة» must show plumbing, home electricity and air conditioning');
    });

    test('a retired type still reads, and is never offered', () {
      final ProjectTypeSpec old = kProjectTypes['cleaningPest']!;
      expect(old.offered, isFalse);
      expect(offeredTypesInFamily(old.family), isNot(contains(old)));
      expect(typesInFamily(old.family), contains(old), reason: 'its projects must still render');
      expect(searchProjectTypes('مكافحة حشرات').map((ProjectTypeSpec t) => t.key), isNot(contains('cleaningPest')));
    });

    test('a service is found by the words a customer types, best match first', () {
      String first(String q) => searchProjectTypes(q).first.key;
      expect(first('سباك'), 'plumbing');
      expect(first('مكيف'), 'hvac');
      expect(first('كهرباء'), 'electrical');
      expect(first('دهان'), 'painting');
      expect(first('تعليق شاشة'), 'satelliteTv');
      expect(first('غسالة'), 'appliances');
      expect(searchProjectTypes('سخان').map((ProjectTypeSpec t) => t.key), contains('waterHeater'));
      expect(searchProjectTypes('  '), isEmpty);
      expect(searchProjectTypes('زززززز'), isEmpty);
    });

    test('the words customers type that found nothing, or the wrong service, on the first day', () {
      // Measured on 20 Nov 2026 against the first build of the search: each of these found nothing or put another
      // service first. Named here, not derived, so a lost keyword or a ranking that slips fails by name.
      const Map<String, String> firstFor = <String, String>{
        'صباغ': 'painting',
        'مبلط': 'tiling', // was «تشطيب داخلي»: both file the trade «مبلط»
        'ونش': 'equipmentRental',
        'بلدوزر': 'equipmentRental',
        'غسيل سجاد': 'cleaning',
        'باب كراج': 'automaticDoors',
        'فتح باب': 'carpentry',
        'تركيب غرفة نوم': 'furnitureAssembly',
        'رش مبيد': 'pestControl',
        'بق الفراش': 'pestControl',
        'بلك': 'materialsSupply',
        'حديد تسليح': 'materialsSupply',
        'حاوية': 'wasteRemoval',
        'بردورات': 'externalWorks',
        'فلة': 'structure',
        'طبلون': 'electrical',
        'قاطع': 'electrical', // was «طرق وأسفلت وجسور», whose hint holds «تقاطعات»
        'كرسي افرنجي': 'plumbing',
        'تهريب مياه': 'leakDetection',
        'برجولة': 'steelStructure',
        'ري': 'gardenCare', // was «ملاعب ومنشآت رياضية», which holds it only at the start of «رياضية»
        'مخطط': 'designSupervision',
        'تمديد سباكة': 'plumbing',
        'تبديل الخلاط': 'plumbing', // «الخلاط» is written nowhere: the keyword is «خلاط»
      };
      firstFor.forEach((String q, String key) {
        expect(searchProjectTypes(q), isNotEmpty, reason: '«$q» finds nothing');
        expect(searchProjectTypes(q).first.key, key, reason: '«$q»');
      });
    });

    test('«توفير عمالة» is found by none of its words, and drawn under no family (legal issue 19, 11 Dec 2026)', () {
      for (final String q in <String>['عمال', 'عامل', 'عمالة', 'توفير عمالة', 'يومية', 'عمال يومية']) {
        expect(searchProjectTypes(q).map((ProjectTypeSpec t) => t.key), isNot(contains('labourHire')), reason: '«$q»');
      }
      final ProjectTypeSpec gone = kProjectTypes['labourHire']!;
      expect(gone.offered, isFalse);
      expect(offeredTypesInFamily(gone.family), isNot(contains(gone)));
      // Its trade «عامل» left the pickers with it, and «مصنعي» is asked for by the construction types instead.
      expect(jobs.map((String j) => j.trim()), isNot(contains('عامل')));
      expect(kRetiredTrades, <String>{'عامل'});
      expect(isRetiredTrade(' عامل '), isTrue);
      expect(isRetiredTrade('مصنعي'), isFalse);
      // A label the app never knew is not retired: the catalogue's own check names it (`unknown_trade`).
      expect(isRetiredTrade('ليست خدمة'), isFalse);
      // The seed retires the icon table's labels `jobs` lacks (project-catalogue.mjs): this set is that difference.
      final Set<String> offered = jobs.map((String j) => j.trim()).toSet();
      expect(serviceIconLabels.where((String l) => !offered.contains(l)).toSet(), kRetiredTrades);
      for (final String key in <String>['structure', 'extension', 'externalWorks']) {
        expect(kProjectTypes[key]!.trades, contains('مصنعي'), reason: key);
      }
      // Seeded, not only found: the frame and the extension put it in the first five the form picks.
      expect(kProjectTypes['structure']!.trades.take(5), contains('مصنعي'));
      expect(kProjectTypes['extension']!.trades.take(5), contains('مصنعي'));
    });

    test('words that name no service are dropped while another is left, and searched alone', () {
      expect(searchProjectTypes('فني ستلايت').first.key, 'satelliteTv');
      expect(searchProjectTypes('فني كاميرات').first.key, 'cctv');
      expect(searchProjectTypes('أبغى سباك').first.key, 'plumbing');
      expect(searchProjectTypes('معلم بناء').first.key, 'structure');
      // Alone, the word is what was typed: «فني» is general maintenance's own keyword.
      expect(searchProjectTypes('فني').map((ProjectTypeSpec t) => t.key), contains('maintenance'));
    });

    test('the first question\'s choices are searched: what a service covers, in the customer\'s words', () {
      // Each word is only a choice of the service's first question — the test checks that too, so a keyword added
      // later cannot make it pass for the wrong reason.
      const Map<String, String> onlyAChoice = <String, String>{
        'جندولة': 'scaffoldingRental',
        'صهريج': 'equipmentRental',
        'دريسنج': 'kitchenCloset',
        'ثعابين': 'pestControl',
        'تكريب': 'gardenCare',
      };
      onlyAChoice.forEach((String word, String key) {
        final ProjectTypeSpec t = kProjectTypes[key]!;
        final String elsewhere = foldForTypeSearch(<String>[t.label, ...t.keywords, t.hint, ...t.trades].join(' '));
        expect(elsewhere, isNot(contains(foldForTypeSearch(word))), reason: '«$word» is not only a choice of $key');
        expect(t.fields.first.options.join(' '), contains(word), reason: key);
        expect(searchProjectTypes(word).first.key, key, reason: '«$word»');
      });
    });

    test('every new service asks its sub-type first, required, before anything else posts', () {
      for (final String key in _added.where((String k) => !k.startsWith('other'))) {
        final ProjectTypeSpec t = kProjectTypes[key]!;
        expect(t.fields, isNotEmpty, reason: '$key asks nothing of its own');
        final SpecField ask = t.fields.first;
        expect(ask.key, '${key}SubType', reason: '$key does not ask what is needed first');
        expect(ask.required, isTrue, reason: '$key posts without saying what is needed');
        expect(ask.kind, anyOf(SpecKind.choice, SpecKind.multiChoice), reason: key);
        for (final ProjectScope scope in t.scopes) {
          expect(validateProjectSpecsSection(t, scope, <String, dynamic>{}, 0), 'اختر ${ask.label}',
              reason: '$key/${scope.name}');
        }
      }
    });
  });

  group('ONLY THE QUESTIONS OF THE SERVICE PICKED', () {
    test('a technician\'s visit is never asked a construction project\'s paperwork', () {
      for (final String key in <String>['plumbing', 'electrical', 'hvac', 'drainage', 'appliances', 'curtains',
                                        'satelliteTv', 'carpentry', 'maintenance']) {
        final ProjectTypeSpec t = kProjectTypes[key]!;
        for (final ProjectScope scope in t.scopes) {
          final List<String> asked = fieldsFor(t, scope).map((SpecField f) => f.key).toList();
          for (final String q in _constructionOnly) {
            expect(asked, isNot(contains(q)), reason: '$key/${scope.name} still asks $q');
          }
        }
      }
    });

    test('work inside a standing building still asks the whole of every shared block', () {
      // All but «توريد المواد», which the scope answers under «توريد وتنفيذ» and «مصنعية فقط» (22 Nov 2026, pathwalk
      // F05). «تشطيب داخلي» left this list the same day: its «مستوى التشطيب» answers «مستوى المواد المطلوب».
      for (final String key in <String>['renovation', 'extension', 'systems']) {
        final ProjectTypeSpec t = kProjectTypes[key]!;
        expect(t.shared, isNull, reason: key);
        final List<String> asked = fieldsFor(t, t.scopes.first).map((SpecField f) => f.key).toList();
        expect(asked, containsAll(<String>[
          for (final String q in _constructionOnly) if (q != 'materialsBy') q,
          ..._whereInTheBuilding, 'materialGrade',
        ]), reason: '$key lost a shared question');
        expect(asked, isNot(contains('materialsBy')), reason: '$key/${t.scopes.first.name}: the scope said it');
      }
      final List<String> finishing =
          fieldsFor(kProjectTypes['finishing']!, ProjectScope.labourOnly).map((SpecField f) => f.key).toList();
      expect(finishing, containsAll(<String>[
        for (final String q in _constructionOnly) if (q != 'materialsBy') q,
        ..._whereInTheBuilding, 'finishLevel',
      ]));
      expect(finishing, isNot(contains('materialGrade')));
    });

    test('a new building, a façade, open ground and civil works are never asked where in a building the work is', () {
      // «الدور» and «يوجد مصعد» ask which floor of a standing building and how its materials go up; there is none on a
      // plot, a road or a quay, and on a new building or a façade the work is every floor.
      for (final String key in <String>[
        ..._wholeBuilding, ..._openGround, ..._civilWorks, 'equipmentRental',
      ]) {
        final ProjectTypeSpec t = kProjectTypes[key]!;
        for (final ProjectScope scope in t.scopes) {
          final List<String> asked = fieldsFor(t, scope).map((SpecField f) => f.key).toList();
          for (final String q in _whereInTheBuilding) {
            expect(asked, isNot(contains(q)), reason: '$key/${scope.name} still asks $q');
          }
          if (key == 'structure') {
            // Its «عدد الأسقف» counts the floors, a slab each (22 Nov 2026, pathwalk F05).
            expect(asked, contains('slabsCount'), reason: key);
            expect(asked, isNot(contains('floors')), reason: '$key/${scope.name}: «عدد الأسقف» is that question');
          } else if (_wholeBuilding.contains(key)) {
            expect(asked, contains('floors'), reason: '$key: how many floors the work covers is the question here');
          }
          if (_openGround.contains(key) || _civilWorks.contains(key)) {
            expect(asked, isNot(contains('floors')), reason: '$key/${scope.name}: there are no floors to count');
          }
          if (_civilWorks.contains(key)) {
            // «حالة العقار»'s choices describe a house («مسكون حالياً»، «قديم يحتاج ترميم»).
            expect(asked, isNot(contains('propertyStatus')), reason: '$key/${scope.name}');
          }
          // Everything else the site and the contract need is still asked.
          expect(asked, containsAll(<String>['accessRoad', 'truckAccess', 'startWindow', 'paymentPreference']),
              reason: '$key/${scope.name}');
        }
      }
    });

    test('a technician in a home, a crew, a mover and a fitter are still asked the floor and the lift', () {
      for (final String key in <String>['plumbing', 'painting', 'bathroom', 'kitchenCloset', 'labourHire', 'moving',
                                        'furnitureAssembly', 'landscape', 'waterproofing']) {
        final ProjectTypeSpec t = kProjectTypes[key]!;
        final List<String> asked = fieldsFor(t, t.scopes.first).map((SpecField f) => f.key).toList();
        expect(asked, containsAll(_whereInTheBuilding), reason: key);
      }
    });

    test('labour hire, a rented machine and furniture assembly are asked only what fits them', () {
      List<String> asked(String key) {
        final ProjectTypeSpec t = kProjectTypes[key]!;
        return <String>{
          for (final ProjectScope s in t.scopes) ...fieldsFor(t, s).map((SpecField f) => f.key),
        }.toList();
      }

      // A crew comes by car: no road, no truck, no parking bay for machines.
      expect(asked('labourHire'), isNot(anyElement(isIn(<String>['accessRoad', 'truckAccess', 'parking']))));
      // A machine needs the way in and a place to stand; its own length replaces «المدة المتوقعة».
      expect(asked('equipmentRental'), containsAll(<String>['accessRoad', 'truckAccess', 'parking']));
      expect(asked('equipmentRental'), isNot(contains('durationExpectation')));
      // The customer's own furniture is the material.
      expect(asked('furnitureAssembly'), isNot(contains('materialGrade')));
      expect(asked('carpentry'), contains('materialGrade'), reason: 'the home visit block itself is unchanged');
    });

    test('a garden is never asked how many floors, a steel structure never whether there is a lift, and each keeps the rest', () {
      // Found by the check after batch 3 (20 Nov 2026): the two shared questions left that fit none of a type's kinds.
      // A garden or a pool has no floors to count (a roof garden is one floor, which «الدور» says); steel goes up by
      // crane or by hand, never in a lift (a roof screen still says its floor, a mezzanine or a stair its floors).
      List<String> everything(ProjectTypeSpec t, ProjectScope scope) => <String>[
            for (final SpecField f in <SpecField>[
              ...t.fields, ...kProjectCommonFields, ...kSiteFields, ...kTimelineFields,
              ...switch (scope.group) {
                ProjectScopeGroup.execution => kExecutionFields,
                ProjectScopeGroup.supply => kSupplyScopeFields,
                ProjectScopeGroup.professional => kProfessionalFields,
              },
            ])
              f.key,
          ];
      // Since 22 Nov 2026 (pathwalk F05) the garden also leaves out «المساحة المشمولة بالعمل» (its «مساحة الحديقة» is
      // that area), and both leave out «توريد المواد» where the scope is its answer.
      for (final (String key, Set<String> gone) in <(String, Set<String>)>[
        ('landscape', <String>{'floors', 'builtArea'}), ('steelStructure', <String>{'hasElevator'}),
      ]) {
        final ProjectTypeSpec t = kProjectTypes[key]!;
        for (final ProjectScope scope in t.scopes) {
          final Set<String> out = <String>{...gone, if (kScopesNamingTheSupplier.contains(scope)) 'materialsBy'};
          expect(fieldsFor(t, scope).map((SpecField f) => f.key).toList(),
              everything(t, scope).where((String k) => !out.contains(k)).toList(),
              reason: '$key/${scope.name}: exactly $out left out, everything else asked in its order');
        }
      }
      expect(kProjectTypes['steelStructure']!.scopes, contains(ProjectScope.supplyOnly),
          reason: 'the supply-only arm above is what proves a steel order keeps its delivery questions');
    });

    test('the services that still ask every shared question are named, each for a reason', () {
      // Work inside a standing building, where every shared question can apply (finishing, renovation, an extension, a
      // bathroom, a kitchen, a building's systems); insulation and openings, whose kinds run from the roof to every floor;
      // and the six catch-alls, which cannot know the work. A type that joins this list is a decision, made here.
      // «تشطيب داخلي» left it on 22 Nov 2026 (pathwalk F05): its «مستوى التشطيب» answers «مستوى المواد المطلوب».
      expect(<String>[
        for (final ProjectTypeSpec t in kProjectTypes.values)
          if (t.offered && t.shared == null) t.key,
      ], unorderedEquals(<String>[
        'extension', 'renovation', 'bathroom', 'kitchenCloset', 'systems', 'waterproofing', 'openings',
        'otherBuild', 'otherImprove', 'otherService', 'otherTechnical', 'otherProfessional', 'otherCivil',
      ]));
    });

    test('a rented machine says how many, on what basis, for how long and who pays the fuel', () {
      final ProjectTypeSpec t = kProjectTypes['equipmentRental']!;
      final Map<String, SpecField> own = <String, SpecField>{for (final SpecField f in t.fields) f.key: f};
      expect(own.keys, containsAll(<String>[
        'equipmentRentalSubType', 'equipmentRentalCount', 'equipmentRentalBasis', 'equipmentRentalLength',
        'equipmentFuelBy',
      ]));
      expect(own['equipmentRentalBasis']!.required, isTrue, reason: 'nobody can price a rental without its basis');
      expect(own['equipmentRentalBasis']!.options,
          <String>['بالساعة', 'باليوم', 'بالأسبوع', 'بالشهر', 'مقطوعية للعمل كله']);
      final int section = sectionsFor(t, ProjectScope.labourOnly)
          .indexWhere((SpecSection s) => s.fields.any((SpecField f) => f.key == 'equipmentRentalBasis'));
      expect(section, isNot(-1));
      expect(validateProjectSpecsSection(t, ProjectScope.labourOnly,
          <String, dynamic>{'equipmentRentalSubType': 'رافعة أو ونش'}, section), 'اختر طريقة التأجير');
    });

    test('every older service asks what it is priced by, after what the work is, and none of it stops a post', () {
      // Named here and not derived (batch 3, 20 Nov 2026): the eleven types that asked only «what kind» until then,
      // and the facts each is priced by, in order. A key lost, renamed or moved fails here.
      const Map<String, List<String>> pricedBy = <String, List<String>>{
        'externalWorks': <String>['externalLengthM', 'externalHeightM', 'externalGatesCount'],
        'sportsFacilities': <String>['sportsCourtsCount', 'sportsCover', 'sportsLighting'],
        'agriWorks': <String>['agriUnitsCount', 'agriWaterSource'],
        'waterproofing': <String>['waterproofingLeakNow', 'waterproofingOldLayer'],
        'openings': <String>['openingsCount', 'openingsSizes'],
        'materialsSupply': <String>['materialsDeliverySchedule'],
        'roads': <String>['roadsLengthM'],
        'utilities': <String>['utilitiesLengthM', 'utilitiesConnections'],
        'waterWorks': <String>['waterWorksDepthM', 'waterWorksCapacityM3'],
        'marine': <String>['marineLengthM', 'marineWaterDepthM'],
        'industrialWorks': <String>['industrialRunningDuringWork'],
      };
      pricedBy.forEach((String key, List<String> keys) {
        final ProjectTypeSpec t = kProjectTypes[key]!;
        expect(t.fields.map((SpecField f) => f.key).toList(), <String>['${key}SubType', ...keys], reason: key);
        for (final SpecField f in t.fields.skip(1)) {
          // Each fits only some of the type's work (a fence's height is no paving's), so it never blocks a post.
          expect(f.required, isFalse, reason: '${f.key} blocks a post');
          expect(f.whenTrue, isNull, reason: '${f.key} is asked of every answer to the sub-type');
          switch (f.kind) {
            case SpecKind.integer:
            case SpecKind.decimal:
              expect(f.min! < f.max!, isTrue, reason: '${f.key} has no range');
              expect(validateSpecField(f, f.min), isNull, reason: f.key);
              expect(validateSpecField(f, f.max), isNull, reason: f.key);
              expect(validateSpecField(f, f.max! + 1), '${f.label}: أعلى قيمة ${f.max}', reason: f.key);
              expect(validateSpecField(f, f.min! - 0.5), '${f.label}: أقل قيمة ${f.min}', reason: f.key);
            case SpecKind.choice:
              expect(f.options.length, inInclusiveRange(2, 5), reason: f.key);
              for (final String o in f.options) {
                expect(o.runes.length, lessThanOrEqualTo(30), reason: '${f.key}: «$o» is longer than a chip should be');
                expect(isOtherAnswer(o), isFalse, reason: '${f.key} spells «أخرى» as an option');
              }
            case SpecKind.boolean:
              break;
            case SpecKind.multiChoice:
            case SpecKind.text:
              fail('${f.key} is ${f.kind.name}: a fact a contractor prices by is a number, a choice or a yes');
          }
        }
        // The sub-type alone still answers the step's own questions: what it asks next is the shared «نوع العقار».
        final SpecField ask = t.fields.first;
        for (final ProjectScope scope in t.scopes) {
          expect(validateProjectSpecsSection(t, scope, <String, dynamic>{ask.key: ask.options.first}, 0), 'اختر نوع العقار',
              reason: '$key/${scope.name}');
        }
      });
    });

    test('the area is asked of a farm or a road as large as it is, and still refuses a mobile number', () {
      final SpecField area = kProjectCommonFields.firstWhere((SpecField f) => f.key == 'builtArea');
      expect(validateSpecField(area, 300000), isNull, reason: '30 hectares under a pivot was refused');
      expect(validateSpecField(area, 10000000), isNull);
      expect(validateSpecField(area, 10000001), '${area.label}: أعلى قيمة 10000000');
      // A Saudi mobile typed in, its leading zero gone: nine digits from 500,000,000.
      expect(validateSpecField(area, 500000000), isNotNull);
      // A hint that sends the customer to the area «أدناه» is true of every contract its type offers.
      int pointed = 0;
      for (final ProjectTypeSpec t in kProjectTypes.values) {
        for (final SpecField f in t.fields.where((SpecField f) => (f.hint ?? '').contains('أدناه'))) {
          pointed++;
          for (final ProjectScope scope in t.scopes) {
            final List<String> step = sectionsFor(t, scope).first.fields.map((SpecField f) => f.key).toList();
            expect(step.indexOf('builtArea'), greaterThan(step.indexOf(f.key)),
                reason: '${t.key}.${f.key}/${scope.name}: «أدناه» points at an area this step does not ask after it');
          }
        }
      }
      expect(pointed, 3, reason: 'externalLengthM, agriUnitsCount and roadsLengthM point at the area');
    });

    test('every shared key a type names is a question of a shared block, and each step still asks something', () {
      final Set<String> shared = <String>{
        for (final SpecField f in <SpecField>[
          ...kProjectCommonFields, ...kSiteFields, ...kTimelineFields,
          ...kExecutionFields, ...kSupplyScopeFields, ...kProfessionalFields,
        ])
          f.key,
      };
      for (final ProjectTypeSpec t in kProjectTypes.values) {
        for (final String k in t.shared ?? const <String>[]) {
          expect(shared, contains(k), reason: '${t.key}.shared names $k, which no shared block asks');
        }
        for (final ProjectScope scope in t.scopes) {
          for (final SpecSection s in sectionsFor(t, scope)) {
            expect(s.fields, isNotEmpty, reason: '${t.key}/${scope.name}: «${s.title}» asks nothing');
          }
        }
      }
    });

    test('a follow-up is sent only while the question it follows is answered yes', () {
      for (final ProjectTypeSpec t in kProjectTypes.values) {
        for (final SpecField f in t.fields.where((SpecField f) => f.whenTrue != null)) {
          final ProjectScope scope = t.scopes.first;
          final Object sample = f.kind == SpecKind.boolean
              ? true
              : (f.kind == SpecKind.integer || f.kind == SpecKind.decimal)
                  ? 1
                  : (f.kind == SpecKind.multiChoice ? <String>[f.options.first] : (f.options.isEmpty ? 'نص' : f.options.first));
          final Map<String, dynamic> no = <String, dynamic>{f.whenTrue!: false, f.key: sample};
          final Map<String, dynamic> yes = <String, dynamic>{f.whenTrue!: true, f.key: sample};
          expect(requestSpecsToSend(t, scope, no).containsKey(f.key), isFalse, reason: '${t.key}.${f.key}');
          expect(requestSpecsToSend(t, scope, yes).containsKey(f.key), isTrue, reason: '${t.key}.${f.key}');
        }
      }
    });
  });

  test('a follow-up nobody is shown is not checked: a stale answer behind a «لا» never stops the form', () {
    // solar asks the backup hours only after «بطاريات تخزين»: yes. An out-of-range answer typed before the customer
    // changed that to no is not drawn and not sent, so it must not refuse the step either.
    final ProjectTypeSpec solar = kProjectTypes['solar']!;
    final SpecField hours = solar.fields.firstWhere((SpecField f) => f.whenTrue != null);
    final int section = sectionsFor(solar, solar.scopes.first)
        .indexWhere((SpecSection s) => s.fields.contains(hours));
    final Map<String, dynamic> base = <String, dynamic>{
      for (final SpecField f in sectionsFor(solar, solar.scopes.first)[section].fields)
        if (f.required)
          f.key: switch (f.kind) {
            SpecKind.multiChoice => <String>[f.options.first],
            SpecKind.choice => f.options.first,
            SpecKind.integer || SpecKind.decimal => f.min ?? 1,
            SpecKind.boolean => true,
            SpecKind.text => 'نص',
          },
    };
    final Object tooMany = (hours.max ?? 72) + 1;
    expect(
        validateProjectSpecsSection(
            solar, solar.scopes.first, <String, dynamic>{...base, hours.whenTrue!: false, hours.key: tooMany}, section),
        isNull,
        reason: 'a hidden follow-up refused the step');
    expect(
        validateProjectSpecsSection(
            solar, solar.scopes.first, <String, dynamic>{...base, hours.whenTrue!: true, hours.key: tooMany}, section),
        '${hours.label}: أعلى قيمة ${hours.max}',
        reason: 'a shown follow-up is checked like any question');
  });

  group('A HINT UNDER EVERY SECTION AND SELECTION', () {
    test('every family, service and section says what it means', () {
      for (final ProjectFamily f in ProjectFamily.values) {
        expect(f.hint.trim(), isNotEmpty, reason: f.name);
      }
      for (final ProjectTypeSpec t in kProjectTypes.values) {
        expect(t.hint.trim(), isNotEmpty, reason: t.key);
        expect(t.hint.trim(), isNot(t.label.trim()), reason: '${t.key}: a hint that repeats the label says nothing');
        for (final ProjectScope scope in t.scopes) {
          for (final SpecSection s in sectionsFor(t, scope)) {
            expect(s.hint.trim(), isNotEmpty, reason: '${t.key}: «${s.title}»');
          }
        }
      }
    });

    test('every question of the project catalogue has a hint, and none repeats its label', () {
      for (final SpecField f in _everyField()) {
        expect(f.hint, isNotNull, reason: '${f.key} has no hint');
        expect(f.hint!.trim(), isNotEmpty, reason: '${f.key} has an empty hint');
        expect(f.hint!.trim(), isNot(f.label.trim()), reason: '${f.key}: the hint repeats the label');
      }
    });
  });
}
