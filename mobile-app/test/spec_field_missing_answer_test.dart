// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What a required question says when nothing is answered (goods plan §3.2, review F14): «اختر {label}» for a question answered by picking, «اكتب {label}» for
// one answered by typing. The sentence lives in `spec_field.dart`, which the goods, the property and the project forms all ask, so each of the three is held
// to it here, and an optional question still says nothing.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/catalogue/spec_field.dart';
import 'package:real_state/data/marketplace/listing_schema.dart' as goods;
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/data/properties/property_schema.dart';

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
      expect(validateSpecs(kPropertyTypes['villa']!, PropertyOfferType.sale, <String, dynamic>{}), 'اكتب عدد غرف النوم');
    });

    test('PROJECT: a bathroom asks to WRITE its number of bathrooms, then to PICK how the site is reached, the property and the start', () {
      final ProjectTypeSpec bathroom = kProjectTypes['bathroom']!;
      const ProjectScope scope = ProjectScope.supplyAndInstall;
      expect(validateProjectSpecsSection(bathroom, scope, <String, dynamic>{}, 0), 'اكتب عدد دورات المياه');
      expect(validateProjectSpecsSection(bathroom, scope, <String, dynamic>{}, 1), 'اختر الوصول للموقع');
      expect(validateProjectSpecsSection(bathroom, scope, <String, dynamic>{}, 2), 'اختر موعد البدء');
    });
  });
}
