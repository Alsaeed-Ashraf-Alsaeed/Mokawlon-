// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 20 Nov 2026, on the project form: «every single service should be there … the questions in the next
// steps should be accurately related only to the service picked … below each section or selection … a hint». Each
// group below holds one of the three, by name, so a later edit that loses one fails here.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show jobs;
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/data/projects/project_type_search.dart';
import 'package:real_state/data/projects/request_draft_rules.dart';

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

/// The questions a construction project asks and a technician's visit never should.
const List<String> _constructionOnly = <String>[
  'hasDrawings', 'decisionMaker', 'accessRoad', 'truckAccess', 'siteStorage', 'permitStatus', 'contractorRequirements',
  'hardDeadline', 'materialsBy',
];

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
      for (final String key in _added) {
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

    test('every new service asks its sub-type first, required, before anything else posts', () {
      for (final String key in _added.where((String k) => !k.startsWith('other'))) {
        final ProjectTypeSpec t = kProjectTypes[key]!;
        expect(t.fields, isNotEmpty, reason: '$key asks nothing of its own');
        final SpecField ask = t.fields.first;
        expect(ask.key, '${key}SubType', reason: '$key does not ask what is needed first');
        expect(ask.required, isTrue, reason: '$key posts without saying what is needed');
        expect(ask.kind, anyOf(SpecKind.choice, SpecKind.multiChoice), reason: key);
        for (final ProjectScope scope in t.scopes) {
          expect(validateProjectSpecsSection(t, scope, <String, dynamic>{}, 0), 'أدخل ${ask.label}',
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

    test('a construction project still asks the whole of every shared block', () {
      for (final String key in <String>['structure', 'turnkey', 'finishing', 'roads']) {
        final ProjectTypeSpec t = kProjectTypes[key]!;
        expect(t.shared, isNull, reason: key);
        final List<String> asked = fieldsFor(t, t.scopes.first).map((SpecField f) => f.key).toList();
        expect(asked, containsAll(_constructionOnly), reason: '$key lost a shared question');
      }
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
