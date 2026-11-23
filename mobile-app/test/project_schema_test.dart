// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show jobs;
import 'package:real_state/data/catalogue/spec_field.dart' show isOtherAnswer, otherAnswer;
import 'package:real_state/data/projects/project_schema.dart';

/// The project catalogue's invariants — the ones that cannot be seen by reading
/// the file, because they are properties of the whole of it.
///
/// The keys here are permanent: a request stores `projectType: 'bathroom'` and
/// a spec answer under `bathroomCount`, and renaming either orphans every
/// document that used it. Nothing here can prevent a rename, but everything
/// here breaks loudly if the shape those keys are used in stops holding.
void main() {
  test('every type belongs to its declared family and can be posted', () {
    kProjectTypes.forEach((String key, ProjectTypeSpec spec) {
      expect(spec.key, key, reason: 'the map key must be the spec key');
      expect(spec.label.trim(), isNotEmpty, reason: '$key has no Arabic label');
      expect(typesInFamily(spec.family), contains(spec),
          reason: '$key is not listed under ${spec.family.name}');
      expect(spec.scopes, isNotEmpty, reason: '$key can never be posted');
      expect(spec.fields, isNotEmpty, reason: '$key asks nothing of its own');
    });
  });

  test('THE ONE THAT MATTERS: every seeded trade exists in the vocabulary', () {
    // `onAskedServiceCreated` fans a new request out by
    // `services array-contains <trade>`. A label misspelt here matches no
    // contractor, the query returns nothing, and the request is published to
    // an empty room — with no error anywhere, because an empty result is not
    // a failure. `jobs` holds at least one entry with a leading space, so the
    // comparison is on trimmed values, which is also how `matchesServices`
    // compares.
    final Set<String> vocabulary =
        jobs.map((String t) => t.trim()).toSet();
    for (final ProjectTypeSpec spec in kProjectTypes.values) {
      expect(spec.trades, isNotEmpty,
          reason: '${spec.key} fans out to nobody');
      for (final String trade in spec.trades) {
        expect(trade, trade.trim(),
            reason: '${spec.key} stores "$trade" untrimmed');
        expect(vocabulary, contains(trade),
            reason: '${spec.key} names "$trade", which is not a known trade');
      }
    }
  });

  test('no project asks more questions than the specs map may hold', () {
    // `firestore.rules` caps `specs` at kMaxProjectSpecEntries. A form that can
    // ask more than the rules will store is a form whose last answers are
    // refused at submit — after the customer has typed them.
    int worst = 0;
    for (final ProjectTypeSpec spec in kProjectTypes.values) {
      for (final ProjectScope scope in spec.scopes) {
        final int asked = fieldsFor(spec, scope).length;
        worst = asked > worst ? asked : worst;
        expect(asked, lessThanOrEqualTo(kMaxProjectSpecEntries),
            reason: '${spec.key} under ${scope.name} asks $asked questions');
      }
    }
    // A floor as well as a ceiling: if composition silently stops composing,
    // every form collapses to the type's own handful and nothing else fails.
    expect(worst, greaterThan(20),
        reason: 'the worst case is only $worst — has composition broken?');
  });

  test('spec keys are unique within every rendered form', () {
    // Two fields sharing a key would write over one another silently, and the
    // second would render with the first's answer.
    for (final ProjectTypeSpec spec in kProjectTypes.values) {
      for (final ProjectScope scope in spec.scopes) {
        final List<String> keys =
            fieldsFor(spec, scope).map((SpecField f) => f.key).toList();
        expect(keys.toSet().length, keys.length,
            reason: '${spec.key} under ${scope.name} repeats a question');
      }
    }
  });

  test('nothing in the catalogue duplicates a top-level document field', () {
    // These are columns on the request, asked by their own controls in the form
    // and — for several of them — filtered on. Asked a second time as a spec,
    // the customer answers twice and the two answers disagree; this is exactly
    // how the marketplace's brand filter came to silently match nothing.
    const Set<String> topLevel = <String>{
      'customerName', 'customerImageUrl', 'customerPhone', 'serviceDetails',
      'date', 'location', 'isOpen', 'status', 'completedAt',
      'applicationsCount', 'views', 'services', 'budgetMin', 'budgetMax',
      'images', 'inspirationImages', 'isUrgent', 'locationUrl',
      'projectType', 'contractScope',
    };
    for (final ProjectTypeSpec spec in kProjectTypes.values) {
      for (final ProjectScope scope in spec.scopes) {
        for (final SpecField f in fieldsFor(spec, scope)) {
          expect(topLevel, isNot(contains(f.key)),
              reason: '${spec.key} asks "${f.key}", which is a document field');
        }
      }
    }
  });

  test('a key never means two different kinds across the catalogue', () {
    // `dimensions` as text in one form and decimal in another is a document
    // whose stored answer cannot be rendered by the form that did not write it.
    final Map<String, SpecKind> seen = <String, SpecKind>{};
    for (final ProjectTypeSpec spec in kProjectTypes.values) {
      for (final ProjectScope scope in spec.scopes) {
        for (final SpecField f in fieldsFor(spec, scope)) {
          final SpecKind? was = seen[f.key];
          if (was != null) {
            expect(f.kind, was, reason: '"${f.key}" is both $was and ${f.kind}');
          }
          seen[f.key] = f.kind;
        }
      }
    }
  });

  test('choice fields offer choices, and nothing else does', () {
    for (final ProjectTypeSpec spec in kProjectTypes.values) {
      for (final ProjectScope scope in spec.scopes) {
        for (final SpecField f in fieldsFor(spec, scope)) {
          final bool isChoice = f.kind == SpecKind.choice ||
              f.kind == SpecKind.multiChoice;
          expect(f.options.isNotEmpty, isChoice,
              reason: '"${f.key}" is ${f.kind} with ${f.options.length} options');
          if (f.min != null && f.max != null) {
            expect(f.min!, lessThanOrEqualTo(f.max!),
                reason: '"${f.key}" has an inverted range');
          }
        }
      }
    }
  });

  test('sectionsFor partitions fieldsFor exactly — no loss, no duplication',
      () {
    // The stepper gates one section at a time and the request page renders the
    // same headings. If the two ever disagreed, a question would be asked on a
    // step nobody validates, or validated on a step nobody shows.
    for (final ProjectTypeSpec spec in kProjectTypes.values) {
      for (final ProjectScope scope in spec.scopes) {
        final List<SpecField> flat = fieldsFor(spec, scope);
        final List<SpecField> fromSections = <SpecField>[
          for (final SpecSection s in sectionsFor(spec, scope)) ...s.fields,
        ];
        expect(fromSections.map((SpecField f) => f.key).toList(),
            flat.map((SpecField f) => f.key).toList(),
            reason: '${spec.key}/${scope.name}: sections do not flatten to the '
                'field list, in order');
        for (final SpecSection s in sectionsFor(spec, scope)) {
          expect(s.title.trim(), isNotEmpty);
          expect(s.fields, isNotEmpty, reason: 'an empty step is a dead step');
        }
      }
    }
  });

  test('every scope files under exactly one group, and all three are used', () {
    final Set<ProjectScopeGroup> groups = <ProjectScopeGroup>{};
    for (final ProjectScope scope in ProjectScope.values) {
      groups.add(scope.group);
      expect(scope.label.trim(), isNotEmpty);
      expect(scope.hint.trim(), isNotEmpty);
    }
    expect(groups.length, ProjectScopeGroup.values.length,
        reason: 'a contract block nothing reaches is a block nobody maintains');
  });

  test('every family has types, and typesInFamily partitions the catalogue',
      () {
    int counted = 0;
    for (final ProjectFamily family in ProjectFamily.values) {
      final List<ProjectTypeSpec> types = typesInFamily(family);
      expect(types, isNotEmpty, reason: '${family.name} is an empty tile');
      expect(family.label.trim(), isNotEmpty);
      counted += types.length;
    }
    expect(counted, kProjectTypes.length);
  });

  test('EVERY FAMILY ENDS WITH ITS CATCH-ALL, WHICH ASKS ONLY WHAT THE WORK IS', () {
    // The owner, 10 Nov 2026: "add other with every select". The type step is a select whose chips are types,
    // so «أخرى» is the last type of each family. Named here and not derived from the catalogue: a family added
    // with no catch-all must fail this, and so must a type added AFTER the catch-all, which would push «أخرى»
    // out of the last place.
    const Map<ProjectFamily, String> catchAll = <ProjectFamily, String>{
      ProjectFamily.build: 'otherBuild',
      ProjectFamily.improve: 'otherImprove',
      ProjectFamily.service: 'otherService',
      ProjectFamily.technical: 'otherTechnical',
      ProjectFamily.professional: 'otherProfessional',
      ProjectFamily.civil: 'otherCivil',
    };
    expect(catchAll.keys.toSet(), ProjectFamily.values.toSet(),
        reason: 'a family with no catch-all named here');
    catchAll.forEach((ProjectFamily family, String key) {
      expect(typesInFamily(family).last.key, key,
          reason: '${family.name} does not end with its catch-all');
      final ProjectTypeSpec spec = kProjectTypes[key]!;
      expect(spec.scopes, ProjectScope.values,
          reason: '$key cannot know which contract the work is under');
      expect(spec.fields.map((SpecField f) => f.key), <String>['projectTypeOther']);
      expect(spec.fields.single.kind, SpecKind.text);
      expect(spec.fields.single.required, isTrue,
          reason: 'a project that says neither a type nor a line cannot be priced');
    });
  });

  test('A CATCH-ALL PROJECT IS NOT POSTED WITHOUT SAYING WHAT IT IS', () {
    for (final String key in <String>[
      'otherBuild', 'otherImprove', 'otherService', 'otherTechnical', 'otherProfessional', 'otherCivil',
    ]) {
      final ProjectTypeSpec spec = kProjectTypes[key]!;
      for (final ProjectScope scope in spec.scopes) {
        // Its own question is the first of the first step; the shared required ones come after it.
        expect(validateProjectSpecsSection(spec, scope, <String, dynamic>{}, 0), 'أدخل نوع المشروع',
            reason: '$key/${scope.name}');
        expect(
            validateProjectSpecsSection(
                spec, scope, <String, dynamic>{'projectTypeOther': '   '}, 0),
            'أدخل نوع المشروع',
            reason: 'blanks are not an answer');
        expect(
            validateProjectSpecsSection(
                spec, scope, <String, dynamic>{'projectTypeOther': 'تركيب مصعد خارجي'}, 0),
            'أدخل نوع العقار',
            reason: 'once written, the next required question speaks: the shared block is unchanged');
        expect(
            validateProjectSpecsSection(
                spec, scope, <String, dynamic>{'projectTypeOther': 'ا' * 501}, 0),
            'نوع المشروع: نص أطول من المسموح');
      }
    }
  });

  test('A SUB-TYPE QUESTION IS A PICK-LIST OF SIX TO TWELVE, AND «أخرى» IS NEVER ONE OF THE OPTIONS', () {
    // «أخرى» is a reserved answer the form adds to every choice question (owner, 10 Nov 2026), not an option:
    // options are stored verbatim and append-only, so a catalogue row that spelt it would draw a second chip.
    // The 6 to 12 is the proposal's rule (project-taxonomy-proposal, section 7: cap 12), held where a list can
    // still grow by one row at a time.
    int seen = 0;
    kProjectTypes.forEach((String key, ProjectTypeSpec spec) {
      for (final SpecField f in spec.fields.where((SpecField f) => f.key.endsWith('SubType'))) {
        seen++;
        expect(f.kind, anyOf(SpecKind.choice, SpecKind.multiChoice), reason: '${f.key} is not a pick-list');
        expect(f.options.length, inInclusiveRange(6, 12), reason: '${f.key} offers ${f.options.length}');
        expect(f.options.toSet().length, f.options.length, reason: '${f.key} repeats an option');
        for (final String o in f.options) {
          expect(o.trim(), o, reason: '${f.key} stores "$o" untrimmed');
          expect(o.runes.length, lessThanOrEqualTo(30), reason: '${f.key}: "$o" is longer than a chip should be');
          expect(isOtherAnswer(o), isFalse, reason: '${f.key} spells «أخرى» as an option: "$o"');
        }
      }
    });
    expect(seen, greaterThan(0), reason: 'no sub-type question found: the naming convention moved?');
  });

  test('A NEW TYPE ASKS ITS SUB-TYPE FIRST, REQUIRED, AND NOTHING ELSE POSTS WITHOUT IT', () {
    // Named here, batch by batch, and not derived from the catalogue: a type listed here that loses its question
    // or its "required" fails, and a new type is added to this list in the batch that adds it.
    const List<String> added = <String>[
      'externalWorks', 'sportsFacilities', 'agriWorks', 'waterproofing', 'openings',
      'materialsSupply', 'equipmentRental', 'cleaningPest',
      'roads', 'utilities', 'waterWorks', 'marine', 'industrialWorks',
    ];
    // What a step asks next once the sub-type is answered: the shared block, except where the type's own questions
    // carry a required one (20 Nov 2026: a rental gained its terms, «طريقة التأجير» required).
    const Map<String, String> nextAsked = <String, String>{'equipmentRental': 'أدخل طريقة التأجير'};
    for (final String key in added) {
      final ProjectTypeSpec spec = kProjectTypes[key]!;
      expect(spec.fields.first.key, '${key}SubType', reason: key);
      final SpecField ask = spec.fields.first;
      expect(ask.required, isTrue, reason: '$key can be posted without saying what the work is');
      expect(ask.kind, SpecKind.choice, reason: key);
      final String next = nextAsked[key] ?? 'أدخل نوع العقار';
      for (final ProjectScope scope in spec.scopes) {
        expect(validateProjectSpecsSection(spec, scope, <String, dynamic>{}, 0), 'أدخل ${ask.label}', reason: '$key/${scope.name}');
        expect(validateProjectSpecsSection(spec, scope, <String, dynamic>{ask.key: ask.options.first}, 0), next,
            reason: '$key/${scope.name}: once answered, the next question speaks');
        expect(validateProjectSpecsSection(spec, scope, <String, dynamic>{ask.key: otherAnswer('شيء آخر')}, 0), next,
            reason: '$key/${scope.name}: a written «أخرى» answers it too');
      }
      expect(typesInFamily(spec.family).map((ProjectTypeSpec t) => t.key), contains(key));
    }
  });

  test('THE SERVICE TYPES OFFER ONLY THE CONTRACTS THAT MAKE SENSE FOR THEM', () {
    // Named here and not derived: nobody installs a supply-only order, and hiring a machine with its driver is
    // labour on the owner's materials. A type that quietly gains a contract it cannot have fails this.
    expect(kProjectTypes['materialsSupply']!.scopes, <ProjectScope>[ProjectScope.supplyOnly]);
    expect(kProjectTypes['equipmentRental']!.scopes, <ProjectScope>[ProjectScope.labourOnly]);
    expect(kProjectTypes['cleaningPest']!.scopes, <ProjectScope>[
      ProjectScope.supplyAndInstall, ProjectScope.labourOnly, ProjectScope.maintenanceContract,
    ]);
  });

  test('THE FOURTH FAMILY IS CIVIL WORKS, NAMED AS THE OWNER NAMED IT, AND ITS TYPES ARE EXECUTION CONTRACTS', () {
    // The owner, 11 Nov: the 4th family «بنية تحتية وأعمال مدنية» is in, as a label only (a request stores its type,
    // never its family). Named here and not derived: the label is the owner's wording, the five types and their
    // order are the proposal's, and nobody supplies a road or designs a quay as a request of this form.
    expect(ProjectFamily.values.last, ProjectFamily.civil, reason: 'civil is the fourth tile, after the three it joins');
    expect(ProjectFamily.civil.label, 'بنية تحتية وأعمال مدنية');
    expect(typesInFamily(ProjectFamily.civil).map((ProjectTypeSpec t) => t.key),
        <String>['roads', 'utilities', 'waterWorks', 'marine', 'industrialWorks', 'otherCivil']);
    for (final String key in <String>['roads', 'utilities', 'waterWorks', 'marine', 'industrialWorks']) {
      expect(kProjectTypes[key]!.scopes, <ProjectScope>[ProjectScope.supplyAndInstall, ProjectScope.labourOnly], reason: key);
    }
  });

  test('the contract block follows the scope, not the type', () {
    final ProjectTypeSpec build = kProjectTypes['structure']!;
    final List<String> execution = fieldsFor(build, ProjectScope.supplyAndInstall)
        .map((SpecField f) => f.key)
        .toList();
    // «توريد المواد» is the scope's own answer here (kScopesNamingTheSupplier); the rest of the block is asked.
    expect(execution, containsAll(<String>['materialGrade', 'permitStatus', 'paymentPreference']));
    expect(execution, isNot(contains('materialsBy')));
    expect(execution, isNot(contains('deliverables')));

    final ProjectTypeSpec design = kProjectTypes['designSupervision']!;
    final List<String> professional = fieldsFor(design, ProjectScope.designOnly)
        .map((SpecField f) => f.key)
        .toList();
    expect(professional, contains('deliverables'));
    expect(professional, isNot(contains('materialsBy')));

    final ProjectTypeSpec kitchen = kProjectTypes['kitchenCloset']!;
    final List<String> supply = fieldsFor(kitchen, ProjectScope.supplyOnly)
        .map((SpecField f) => f.key)
        .toList();
    expect(supply, contains('quantitiesKnown'));
    expect(supply, isNot(contains('materialsBy')));
  });

  test('THE FIVE BUILD TYPES GAIN THEIR SUB-TYPE (B6 D1): asked first, one shared building list, sitework\'s rows appended', () {
    // Named here and not derived: each existing build type and the question it gained (proposal section 3, rule 8:
    // these types already asked a required question or propertyKind). Optional, except «نوع المبنى»: since 22 Nov 2026
    // (pathwalk F05) structure and turnkey ask it INSTEAD of «نوع العقار», so it is required as that one was.
    const Map<String, (String, bool)> asks = <String, (String, bool)>{
      'structure': ('buildingSubType', true),
      'turnkey': ('buildingSubType', true),
      'extension': ('extensionSubType', false),
      'steelStructure': ('steelStructureSubType', false),
    };
    asks.forEach((String type, (String, bool) want) {
      final ProjectTypeSpec spec = kProjectTypes[type]!;
      final SpecField ask = spec.fields.first;
      expect(ask.key, want.$1, reason: '$type asks its sub-type first');
      expect(ask.required, want.$2, reason: type);
      expect(ask.kind, SpecKind.choice, reason: '$type: one answer (rule 1)');
      for (final ProjectScope scope in spec.scopes) {
        expect(validateProjectSpecsSection(spec, scope, <String, dynamic>{}, 0) == 'أدخل ${ask.label}', want.$2,
            reason: '$type/${scope.name}');
      }
    });
    // structure and turnkey ask the SAME question: one declaration, so the two cannot drift into two lists.
    expect(identical(kProjectTypes['structure']!.fields.first, kProjectTypes['turnkey']!.fields.first), isTrue);
    expect(kProjectTypes['structure']!.fields.first.options.length, 12);

    // sitework's kind IS its sub-type axis: the seven old options keep their place and the eight new ones follow,
    // because an option is stored verbatim (a reorder or a rename orphans what was posted).
    final SpecField sitework = kProjectTypes['sitework']!.fields.firstWhere((SpecField f) => f.key == 'siteworkKind');
    expect(sitework.options, <String>[
      'حفر', 'ردم', 'تسوية', 'أساسات', 'هدم مبنى قائم', 'إزالة مخلفات', 'رصف',
      'دك وتحسين التربة', 'تنظيف وتجريف الأرض', 'فحص تربة وحفر اختباري', 'تدعيم جوانب الحفر (شورنج)',
      'حفر خنادق للخدمات', 'كسر ونسف الصخور', 'نزح المياه الجوفية', 'خوازيق وأساسات عميقة',
    ]);
    expect(sitework.required, isTrue);

    // the trades the sub-types widen (proposal 4.16), each one that exists in jobs, within the form's five
    expect(kProjectTypes['sitework']!.trades, contains('فحص تربة و مختبرات'));
    expect(kProjectTypes['steelStructure']!.trades, contains('بيوت شعر و خيام'));
    for (final String type in <String>['sitework', 'steelStructure']) {
      expect(kProjectTypes[type]!.trades.length, lessThanOrEqualTo(5), reason: type);
      for (final String t in kProjectTypes[type]!.trades) {
        expect(jobs, contains(t), reason: '$type seeds «$t», which is not a trade');
      }
    }
  });

  test('THE SIX IMPROVE TYPES GAIN THEIR SUB-TYPE (B6 D2): asked first, OPTIONAL, one answer; facade seeds the electrician', () {
    // Named here and not derived, with each list's length, so a row lost or added in the catalogue is seen here.
    const Map<String, (String, int)> asks = <String, (String, int)>{
      'finishing': ('finishingSubType', 12),
      'renovation': ('renovationSubType', 9),
      'bathroom': ('bathroomSubType', 8),
      'kitchenCloset': ('kitchenClosetSubType', 11),
      'facade': ('facadeSubType', 7),
      'landscape': ('landscapeSubType', 11),
    };
    asks.forEach((String type, (String, int) want) {
      final ProjectTypeSpec spec = kProjectTypes[type]!;
      expect(spec.family, ProjectFamily.improve, reason: type);
      final SpecField ask = spec.fields.first;
      expect(ask.key, want.$1, reason: '$type asks its sub-type first');
      expect(ask.options.length, want.$2, reason: type);
      expect(ask.required, isFalse, reason: '$type: an existing type must still post without its sub-type');
      expect(ask.kind, SpecKind.choice, reason: '$type: one answer (rule 1)');
      for (final ProjectScope scope in spec.scopes) {
        expect(validateProjectSpecsSection(spec, scope, <String, dynamic>{}, 0), isNot('أدخل ${ask.label}'), reason: '$type/${scope.name}');
      }
    });
    // the facade's lighting row needs an electrician (proposal 4.16), the fifth of its seeds
    final List<String> facade = kProjectTypes['facade']!.trades;
    expect(facade.last, 'كهربائي');
    expect(facade.length, lessThanOrEqualTo(5));
    for (final String t in facade) {
      expect(jobs, contains(t), reason: 'facade seeds «$t», which is not a trade');
    }
  });

  test('THE SERVICE TYPES (B6 D3): moving and design gain their sub-type (first, one answer, design the SAME building list); '
      'systems and maintenance grow their own question by appending; no trade seed moves', () {
    final ProjectTypeSpec moving = kProjectTypes['moving']!, design = kProjectTypes['designSupervision']!;
    final SpecField structureAsk = kProjectTypes['structure']!.fields.first;
    // Design moved to «هندسة وتوريد وتأجير» on 20 Nov 2026 (six families); the family is never stored.
    // Design's «نوع المبنى» is required since 22 Nov 2026 (pathwalk F05): it is asked instead of «نوع العقار».
    for (final (ProjectTypeSpec spec, String key, int count, ProjectFamily family, bool required)
        in <(ProjectTypeSpec, String, int, ProjectFamily, bool)>[
      (moving, 'movingSubType', 8, ProjectFamily.service, false),
      (design, 'buildingSubType', 12, ProjectFamily.professional, true),
    ]) {
      expect(spec.family, family, reason: spec.key);
      final SpecField ask = spec.fields.first;
      expect(ask.key, key, reason: '${spec.key} asks its sub-type first');
      expect(ask.options.length, count, reason: spec.key);
      expect(ask.required, required, reason: spec.key);
      expect(ask.kind, SpecKind.choice, reason: '${spec.key}: one answer (rule 1)');
      for (final ProjectScope scope in spec.scopes) {
        expect(validateProjectSpecsSection(spec, scope, <String, dynamic>{}, 0) == 'أدخل ${ask.label}', required,
            reason: '${spec.key}/${scope.name}');
      }
    }
    expect(identical(design.fields.first, structureAsk), isTrue, reason: 'design asks the ONE building list D1 declared');
    // design's old free text «نوع المبنى المطلوب تصميمه» is asked no more (pathwalk F05, 22 Nov 2026): it was «نوع المبنى»
    // a second time. Its key is never given to another question.
    expect(design.fields.map((SpecField f) => f.key), <String>['buildingSubType', 'landArea', 'designStage']);
    for (final ProjectTypeSpec t in kProjectTypes.values) {
      expect(t.fields.map((SpecField f) => f.key), isNot(contains('buildingType')), reason: t.key);
    }

    // systems: the eight it had, in their order, then the eleven; still required (it was).
    final SpecField system = kProjectTypes['systems']!.fields.firstWhere((SpecField f) => f.key == 'systemKind');
    expect(system.options, <String>[
      'طاقة شمسية', 'كاميرات مراقبة', 'إنذار وإطفاء حريق', 'مصعد', 'أبواب أوتوماتيكية', 'شبكة بيانات', 'أنظمة صوت', 'تكييف مركزي',
      'تمديدات كهرباء وإنارة', 'تركيب مكيفات سبليت', 'تمديدات سباكة (مياه وصرف)', 'لوحات توزيع وتأريض', 'مولد كهرباء احتياطي',
      'منزل ذكي وتحكم آلي', 'بصمة ودخول وانتركم', 'تمديد غاز', 'غرف تبريد وتجميد', 'تهوية وشفط (مطابخ ومواقف)', 'شاحن سيارات كهربائية',
    ]);
    expect(system.required, isTrue);
    // maintenance: the eight it had, the old literal «أخرى» kept where it was, then the eight new ones.
    final SpecField fault = kProjectTypes['maintenance']!.fields.firstWhere((SpecField f) => f.key == 'faultKind');
    expect(fault.options, <String>[
      'سباكة', 'كهرباء', 'تكييف', 'تسربات مياه', 'مجاري', 'أبواب ونوافذ', 'دهانات', 'أخرى',
      'صيانة عامة متنوعة', 'بلاط وأرضيات', 'جبس وأسقف معلقة', 'نجارة وأقفال', 'ترميمات بسيطة (جدران وتشققات)', 'مضخات وخزانات مياه',
      'مسبح ومضخاته', 'شبكة ري وحديقة',
    ]);
    expect(fault.required, isTrue);
    for (final SpecField f in <SpecField>[system, fault]) {
      expect(f.options.toSet().length, f.options.length, reason: '${f.key} repeats an option');
    }
    // The trade seeds stay: systems and maintenance already seed five (the form's cap), so 4.16's extra rows would never be offered.
    expect(kProjectTypes['systems']!.trades, <String>['كهربائي', 'طاقة شمسية', 'كاميرات مراقبة و أنظمة أمنية', 'أنظمة إنذار و إطفاء حريق', 'مصاعد']);
    expect(kProjectTypes['maintenance']!.trades, <String>['صيانة و تشغيل', 'سباك', 'كهربائي', 'فني تكييف', 'كشف تسربات المياه']);
  });

  test('every project is asked when to start and how its site is reached; a construction project, the whole site block', () {
    // The two blocks the whole catalogue exists for. A type that skipped them would be a request a contractor still
    // has to phone about. Since 20 Nov 2026 a service asks only the shared questions that apply to it (owner: «the
    // questions in the next steps should be accurately related only to the service picked»): a plumber is not asked
    // whether a truck can reach the house, but every project still says when, and how to get in.
    for (final ProjectTypeSpec spec in kProjectTypes.values) {
      for (final ProjectScope scope in spec.scopes) {
        final List<String> keys =
            fieldsFor(spec, scope).map((SpecField f) => f.key).toList();
        expect(keys, contains('startWindow'), reason: spec.key);
        expect(keys, contains('accessNotes'), reason: spec.key);
        if (spec.shared == null) {
          expect(keys, containsAll(<String>['accessRoad', 'propertyKind']), reason: spec.key);
        }
      }
    }
  });

  group('projectScopeFrom', () {
    test('reads a stored name, and degrades to the widest block', () {
      expect(projectScopeFrom('labourOnly'), ProjectScope.labourOnly);
      expect(projectScopeFrom(' supervision '), ProjectScope.supervision);
      // Unknown, empty, wrong type, and legacy documents that have no scope at
      // all: the default must be the scope whose questions are the superset, so
      // an unrecognised value never hides answers that were actually given.
      expect(projectScopeFrom('somethingElse'), ProjectScope.supplyAndInstall);
      expect(projectScopeFrom(''), ProjectScope.supplyAndInstall);
      expect(projectScopeFrom(null), ProjectScope.supplyAndInstall);
      expect(projectScopeFrom(7), ProjectScope.supplyAndInstall);
    });
  });

  group('projectTypeSpec', () {
    test('a type this build does not know reads as null, not a crash', () {
      expect(projectTypeSpec('bathroom')?.key, 'bathroom');
      // A request written by a newer build, and every request in production
      // written before this catalogue existed.
      expect(projectTypeSpec('somethingNewer'), isNull);
      expect(projectTypeSpec(''), isNull);
      expect(projectTypeSpec(null), isNull);
      expect(projectTypeSpec(42), isNull);
    });
  });

  group('validateProjectSpecs', () {
    final ProjectTypeSpec bathroom = kProjectTypes['bathroom']!;
    const ProjectScope scope = ProjectScope.supplyAndInstall;

    Map<String, dynamic> answered() => <String, dynamic>{
          'bathroomCount': 2,
          'propertyKind': 'شقة',
          'propertyStatus': 'مسكون حالياً',
          'accessRoad': 'شارع فرعي',
          'startWindow': 'خلال أسبوع',
          'materialsBy': 'على المقاول بالكامل',
        };

    test('a fully answered form passes', () {
      expect(validateProjectSpecs(bathroom, scope, answered()), isNull);
    });

    test('a missing required answer is reported in the settled dialect', () {
      final Map<String, dynamic> specs = answered()..remove('accessRoad');
      expect(validateProjectSpecs(bathroom, scope, specs),
          'أدخل الوصول للموقع');
    });

    test('an off-list choice is refused', () {
      final Map<String, dynamic> specs = answered()
        ..['propertyKind'] = 'قصر فضائي';
      expect(validateProjectSpecs(bathroom, scope, specs),
          'نوع العقار: اختر من القائمة');
    });

    test('a number outside its bounds is refused', () {
      final Map<String, dynamic> specs = answered()..['bathroomCount'] = 0;
      expect(validateProjectSpecs(bathroom, scope, specs),
          'عدد دورات المياه: أقل قيمة 1');
    });

    test('a map larger than the rules will store is refused first', () {
      final Map<String, dynamic> specs = answered();
      for (int i = 0; i < kMaxProjectSpecEntries + 1; i++) {
        specs['junk$i'] = i;
      }
      expect(validateProjectSpecs(bathroom, scope, specs),
          'عدد المواصفات أكبر من المسموح');
    });

    test('a binding deadline with no start date is refused, but only after '
        'every field-level problem', () {
      final Map<String, dynamic> ok = answered()
        ..['startWindow'] = 'غير محدد'
        ..['hardDeadline'] = 'قبل رمضان';
      expect(validateProjectSpecs(bathroom, scope, ok),
          'حدد موعد البدء قبل تحديد موعد نهائي');

      // A field-level problem still wins: it is the one the customer is
      // looking at.
      final Map<String, dynamic> both = ok..remove('propertyKind');
      expect(validateProjectSpecs(bathroom, scope, both), 'أدخل نوع العقار');

      // An empty deadline is not a deadline.
      final Map<String, dynamic> blank = answered()
        ..['startWindow'] = 'غير محدد'
        ..['hardDeadline'] = '   ';
      expect(validateProjectSpecs(bathroom, scope, blank), isNull);
    });
  });

  group('validateProjectSpecsSection', () {
    final ProjectTypeSpec bathroom = kProjectTypes['bathroom']!;
    const ProjectScope scope = ProjectScope.supplyAndInstall;

    test('a step reports only its own problems', () {
      // Nothing answered at all. Step 0 must complain about step 0's fields and
      // say nothing about the site or the contract, or the stepper refuses to
      // advance for a reason on a screen the customer has not reached.
      final Map<String, dynamic> empty = <String, dynamic>{};
      expect(validateProjectSpecsSection(bathroom, scope, empty, 0),
          'أدخل عدد دورات المياه');
      expect(validateProjectSpecsSection(bathroom, scope, empty, 1),
          'أدخل الوصول للموقع');
      expect(validateProjectSpecsSection(bathroom, scope, empty, 2),
          'أدخل موعد البدء');
      // The contract step's one required question, «توريد المواد», is the scope's own answer under «توريد وتنفيذ»
      // (kScopesNamingTheSupplier), so it asks nothing that blocks; a maintenance contract, which names no supplier,
      // still does (a technical system's).
      expect(validateProjectSpecsSection(bathroom, scope, empty, 3), isNull);
      final ProjectTypeSpec cctv = kProjectTypes['cctv']!;
      expect(validateProjectSpecsSection(cctv, ProjectScope.maintenanceContract, empty, 3), 'أدخل توريد المواد');
      expect(validateProjectSpecsSection(cctv, ProjectScope.labourOnly, empty, 3), isNull);
    });

    test('an index off either end is not an error', () {
      expect(validateProjectSpecsSection(bathroom, scope, <String, dynamic>{}, -1),
          isNull);
      expect(validateProjectSpecsSection(bathroom, scope, <String, dynamic>{}, 99),
          isNull);
    });
  });
}
