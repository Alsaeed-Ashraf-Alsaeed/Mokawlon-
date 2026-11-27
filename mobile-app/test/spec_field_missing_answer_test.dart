// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What a required question says when nothing is answered (goods plan §3.2, review F14): «اختر {label}» for a question answered by picking, «اكتب {label}» for
// one answered by typing. The sentence lives in `spec_field.dart`, which the goods, the property and the project forms all ask, so each of the three is held
// to it here, and an optional question still says nothing.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/catalogue/spec_field.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart' as plan;
import 'package:real_state/data/marketplace/listing_schema.dart' as goods;
import 'package:real_state/data/projects/project_schema.dart' as project;
import 'package:real_state/data/properties/property_schema.dart' as property;

SpecField _field(SpecKind kind, {bool required = true}) =>
    SpecField(key: 'k', label: 'السؤال', kind: kind, options: const <String>['أ', 'ب'], required: required);

void main() {
  group('validateSpecField, a required question left empty', () {
    test('a CHOICE, SEVERAL CHOICES and a YES-NO are asked to be picked: «اختر …»', () {
      expect(validateSpecField(_field(SpecKind.choice), null), 'اختر السؤال');
      expect(validateSpecField(_field(SpecKind.choice), ''), 'اختر السؤال', reason: 'a blank is not an answer');
      expect(validateSpecField(_field(SpecKind.multiChoice), const <String>[]), 'اختر السؤال', reason: 'nothing ticked is not an answer');
      expect(validateSpecField(_field(SpecKind.boolean), null), 'اختر السؤال');
    });

    test('a NUMBER and a TEXT are asked to be written: «اكتب …»', () {
      expect(validateSpecField(_field(SpecKind.integer), null), 'اكتب السؤال');
      expect(validateSpecField(_field(SpecKind.decimal), null), 'اكتب السؤال');
      expect(validateSpecField(_field(SpecKind.text), '   '), 'اكتب السؤال', reason: 'blanks are not an answer');
    });

    test('an OPTIONAL question, left empty, says nothing; a wrong answer keeps its own sentence', () {
      for (final SpecKind kind in SpecKind.values) {
        expect(validateSpecField(_field(kind, required: false), null), isNull, reason: kind.name);
      }
      expect(validateSpecField(_field(SpecKind.integer), 'كثير'), 'السؤال: أدخل رقمًا صحيحًا', reason: 'the number\'s own refusal is unchanged');
      expect(validateSpecField(_field(SpecKind.choice), 'ج'), 'السؤال: اختر من القائمة', reason: 'the choice\'s own refusal is unchanged');
    });

    test('«أدخل» is said by nothing: every kind of question is asked in its own verb', () {
      for (final SpecKind kind in SpecKind.values) {
        expect(validateSpecField(_field(kind), null), isNot(startsWith('أدخل')), reason: kind.name);
      }
    });
  });

  group('a question that carries its own sentence (SpecField.missingSentence)', () {
    // The owner, 27 Nov 2026, through the goods lane: «مطلوب التوصيل للموقع» read «اختر مطلوب التوصيل للموقع»; his own: «حدّد إن كان التوصيل للموقع مطلوبًا».
    const String own = 'حدّد إن كان التوصيل للموقع مطلوبًا';

    test('a REQUIRED question left empty says its OWN sentence, whatever its kind, never the generated one', () {
      for (final SpecKind kind in SpecKind.values) {
        final SpecField f = SpecField(key: 'k', label: 'السؤال', kind: kind, options: const <String>['أ', 'ب'], required: true, missingSentence: 'جملتي');
        expect(missingAnswerSentence(f), 'جملتي', reason: kind.name);
        expect(validateSpecField(f, null), 'جملتي', reason: '${kind.name}: validateSpecField is the door every form asks');
        expect(validateSpecField(f, ''), 'جملتي', reason: '${kind.name}: a blank is not an answer');
      }
    });

    test('an OPTIONAL question with a sentence says nothing, and an ANSWERED one is judged as any other', () {
      const SpecField optional = SpecField(key: 'k', label: 'السؤال', kind: SpecKind.integer, missingSentence: 'جملتي');
      expect(validateSpecField(optional, null), isNull, reason: 'the sentence is for a required question left empty, only');
      const SpecField required = SpecField(key: 'k', label: 'السؤال', kind: SpecKind.integer, required: true, missingSentence: 'جملتي');
      expect(validateSpecField(required, 'كثير'), 'السؤال: أدخل رقمًا صحيحًا', reason: 'a wrong answer keeps the kind\'s own refusal');
      expect(validateSpecField(required, 5), isNull);
    });

    test('the sentence is the FIELD\'S: the same key and label without it say the generated one (not found by label or key)', () {
      const SpecField same = SpecField(key: 'deliveryToSite', label: 'مطلوب التوصيل للموقع', kind: SpecKind.boolean, required: true);
      expect(missingAnswerSentence(same), 'اختر مطلوب التوصيل للموقع', reason: 'the old sentence stays the rule for a field with no sentence of its own');
      expect(missingAnswerSentence(same), isNot(own));
    });

    test('PROJECT: «مطلوب التوصيل للموقع» (supply only) asks in the owner\'s words, in the field, the section check and the whole-form check', () {
      final SpecField delivery = project.kSupplyScopeFields.firstWhere((SpecField f) => f.key == 'deliveryToSite');
      expect(delivery.required, isTrue, reason: 'CONTROL: the question this guards is still required');
      expect(delivery.kind, SpecKind.boolean);
      expect(delivery.missingSentence, own);
      expect(validateSpecField(delivery, null), own);
      expect(validateSpecField(delivery, true), isNull);
      expect(validateSpecField(delivery, false), isNull, reason: '«لا» is an answer');

      final project.ProjectTypeSpec kitchen = project.kProjectTypes['kitchenCloset']!;
      const project.ProjectScope scope = project.ProjectScope.supplyOnly;
      expect(project.validateProjectSpecs(kitchen, scope, <String, dynamic>{'unitKind': 'مطبخ', 'propertyKind': 'فيلا', 'propertyStatus': 'جديد غير مسكون', 'accessRoad': 'شارع فرعي', 'startWindow': 'خلال أسبوع', 'quantitiesKnown': 'تقديرية'}), own);
      final List<project.SpecSection> sections = project.sectionsFor(kitchen, scope);
      final int at = sections.indexWhere((project.SpecSection s) => s.fields.any((SpecField f) => f.key == 'deliveryToSite'));
      expect(at, isNonNegative, reason: 'the supply-only form asks the question');
      expect(project.validateProjectSpecsSection(kitchen, scope, <String, dynamic>{}, at), own);
    });

    test('GOODS: the same key and label, optional there, has no sentence of its own and says nothing left empty', () {
      // It lives in the extras a «مطلوب» ad adds (`kWantedFields`); found by walking what the goods form asks of every type under every offer too.
      final List<SpecField> goodsDelivery = <SpecField>[
        ...goods.kWantedFields.where((SpecField f) => f.key == 'deliveryToSite'),
        for (final goods.ListingTypeSpec t in goods.kListingTypes.values)
          for (final goods.ListingOfferType o in t.offerTypes)
            ...goods.fieldsFor(t, o).where((SpecField f) => f.key == 'deliveryToSite'),
      ];
      expect(goodsDelivery, isNotEmpty, reason: 'CONTROL: the goods catalogue asks it somewhere');
      for (final SpecField f in goodsDelivery) {
        expect(f.label, 'مطلوب التوصيل للموقع', reason: 'CONTROL: the same label as the project\'s');
        expect(f.required, isFalse);
        expect(f.missingSentence, isNull);
        expect(validateSpecField(f, null), isNull);
      }
    });

    test('NO OTHER question of the three catalogues carries one: the field is not a way round the verb rule', () {
      final Set<String> withOwn = <String>{};
      void walk(String where, Iterable<SpecField> fields) {
        for (final SpecField f in fields) {
          if (f.missingSentence != null) withOwn.add('$where|${f.key}');
        }
      }
      // Every question each form can ask, as the form asks it (as the walk below does for the required ones), and the blocks they are cut from.
      for (final goods.ListingTypeSpec t in goods.kListingTypes.values) {
        for (final goods.ListingOfferType o in t.offerTypes) {
          walk('goods', goods.fieldsFor(t, o));
          for (final String unit in <String>['', ...t.units]) {
            walk('goods', plan.unitBoundFieldsFor(t, o, unit));
          }
          walk('goods', plan.priceTermFieldsFor(t, o, const <String, dynamic>{}));
        }
      }
      walk('goods', goods.kWantedFields);
      for (final property.PropertyTypeSpec t in property.kPropertyTypes.values) {
        for (final property.PropertyOfferType o in property.PropertyOfferType.values) {
          walk('property', property.fieldsFor(t, o));
        }
      }
      for (final project.ProjectTypeSpec t in project.kProjectTypes.values) {
        for (final project.ProjectScope s in project.ProjectScope.values) {
          walk('project', project.fieldsFor(t, s));
        }
      }
      walk('project', project.kExecutionFields);
      walk('project', project.kSupplyScopeFields);
      walk('project', project.kProfessionalFields);
      expect(withOwn, <String>{'project|deliveryToSite'});
    });
  });

  group('the three catalogues say it', () {
    test('GOODS: cement sold by the ton asks to PICK its packaging', () {
      final goods.ListingTypeSpec cement = goods.kListingTypes['cement']!;
      final SpecField packaging = cement.fields.firstWhere((SpecField f) => f.key == 'packaging');
      expect(validateSpecField(packaging, null), 'اختر ${packaging.label}');
    });

    test('PROPERTY: a villa for sale asks to WRITE its bedrooms', () {
      expect(property.validateSpecs(property.kPropertyTypes['villa']!, property.PropertyOfferType.sale, <String, dynamic>{}), 'اكتب عدد غرف النوم');
    });

    test('PROJECT: a bathroom asks to WRITE its number of bathrooms, then to PICK how the site is reached, the property and the start', () {
      final project.ProjectTypeSpec bathroom = project.kProjectTypes['bathroom']!;
      const project.ProjectScope scope = project.ProjectScope.supplyAndInstall;
      expect(project.validateProjectSpecsSection(bathroom, scope, <String, dynamic>{}, 0), 'اكتب عدد دورات المياه');
      expect(project.validateProjectSpecsSection(bathroom, scope, <String, dynamic>{}, 1), 'اختر الوصول للموقع');
      expect(project.validateProjectSpecsSection(bathroom, scope, <String, dynamic>{}, 2), 'اختر موعد البدء');
    });
  });

  group('no required sentence gives two orders in a row (review M1)', () {
    // Every required question the three catalogues can ask, as each form asks it: the goods catalogue for every type under every offer it takes, with the questions
    // step 3 asks for every unit it can be counted in and the price terms; the property catalogue for every type and offer; the project catalogue for every type and scope.
    final Map<String, SpecField> asked = <String, SpecField>{};
    void add(String where, SpecField f) {
      if (f.required) asked['$where|${f.key}|${f.label}'] = f;
    }

    for (final goods.ListingTypeSpec t in goods.kListingTypes.values) {
      for (final goods.ListingOfferType o in t.offerTypes) {
        goods.fieldsFor(t, o).forEach((SpecField f) => add('goods', f));
        for (final String unit in <String>['', ...t.units]) {
          plan.unitBoundFieldsFor(t, o, unit).forEach((SpecField f) => add('goods', f));
        }
        plan.priceTermFieldsFor(t, o, const <String, dynamic>{}).forEach((SpecField f) => add('goods', f));
      }
    }
    for (final property.PropertyTypeSpec t in property.kPropertyTypes.values) {
      for (final property.PropertyOfferType o in property.PropertyOfferType.values) {
        property.fieldsFor(t, o).forEach((SpecField f) => add('property', f));
      }
    }
    for (final project.ProjectTypeSpec t in project.kProjectTypes.values) {
      for (final project.ProjectScope s in project.ProjectScope.values) {
        project.fieldsFor(t, s).forEach((SpecField f) => add('project', f));
      }
    }

    const Set<String> orders = <String>{'اختر', 'اكتب', 'حدد', 'أدخل', 'ادخل'};

    test('the walk is not empty: the three catalogues ask well over 90 distinct required questions', () {
      expect(asked.keys.where((String k) => k.startsWith('goods|')), isNotEmpty);
      expect(asked.keys.where((String k) => k.startsWith('property|')), isNotEmpty);
      expect(asked.keys.where((String k) => k.startsWith('project|')), isNotEmpty);
      expect(asked.length, greaterThan(90));
    });

    test('EVERY required question: its sentence opens with ONE order, «اختر» or «اكتب», and the second word is not another', () {
      final List<String> bad = <String>[];
      for (final MapEntry<String, SpecField> e in asked.entries) {
        // A question that carries its own sentence is held to it above (the owner's words, one question); the verb rule is for the generated ones.
        if (e.value.missingSentence != null) continue;
        final List<String> words = missingAnswerSentence(e.value).split(' ');
        if (!(words.first == 'اختر' || words.first == 'اكتب') || (words.length > 1 && orders.contains(words[1]))) {
          bad.add('${e.key} -> ${missingAnswerSentence(e.value)}');
        }
      }
      expect(bad, isEmpty, reason: 'two orders in a row, or no order');
    });

    test('«حدد الصنف», the question every «أخرى» goods type asks, says «اكتب الصنف»', () {
      final SpecField other = goods.kListingTypes['otherBinders']!.fields.single;
      expect(other.label, 'حدد الصنف', reason: 'CONTROL: the label this guards is still the one that starts with an order');
      expect(missingAnswerSentence(other), 'اكتب الصنف');
      expect(validateSpecField(other, null), 'اكتب الصنف');
    });

    test('a label that is only «حدد» keeps it, and one that merely starts with the letters is left alone', () {
      expect(missingAnswerSentence(const SpecField(key: 'k', label: 'حدد', kind: SpecKind.text, required: true)), 'اكتب حدد');
      expect(missingAnswerSentence(const SpecField(key: 'k', label: 'حددة', kind: SpecKind.text, required: true)), 'اكتب حددة');
    });
  });
}
