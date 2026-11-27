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
