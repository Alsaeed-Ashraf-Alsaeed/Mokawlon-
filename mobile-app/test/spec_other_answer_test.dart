// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 10 Nov 2026: "in publish your project you have to add other with every select", and "in the add a
// property there should be an other select". Every choice and multi-choice question of the property and project
// forms ends with «أخرى» and a box to say what it is; the answer is stored as «أخرى: <text>» in the same flat
// `specs` entry (no new key, so the API's cap on the map is untouched). The marketplace form asks for it since goods B5
// (every choice of the catalogue but the two the board indexes: «الحالة» and «نطاق التوصيل»). Held here: the stored shape,
// what validation accepts and refuses, the chip and its box on screen, and which forms ask for it.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/catalogue/spec_field.dart';
import 'package:real_state/data/marketplace/listing_schema.dart' as listing;
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/data/properties/property_schema.dart' as property;
import 'package:real_state/ui/widgets/properties/spec_field_input.dart';

const SpecField _one = SpecField(key: 'k', label: 'نوع التشطيب', kind: SpecKind.choice, options: <String>['لوكس', 'عادي']);
const SpecField _many = SpecField(key: 'm', label: 'الخدمات', kind: SpecKind.multiChoice, options: <String>['مصعد', 'مسبح']);
const SpecField _hasOther =
    SpecField(key: 'o', label: 'الأرضية', kind: SpecKind.choice, options: <String>['بلاط', 'أخرى']);

void main() {
  group('THE STORED SHAPE', () {
    test('«أخرى: » and what was written; bare «أخرى» while nothing is written', () {
      expect(otherAnswer('عزل مائي'), 'أخرى: عزل مائي');
      expect(otherAnswer('  عزل  '), 'أخرى: عزل');
      expect(otherAnswer('   '), kOtherOption);
      expect(otherText('أخرى: عزل مائي'), 'عزل مائي');
      expect(otherText(kOtherOption), '');
      expect(otherText('لوكس'), '');
      expect(isOtherAnswer('أخرى: x'), isTrue);
      expect(isOtherAnswer(kOtherOption), isTrue);
      expect(isOtherAnswer('لوكس'), isFalse);
      expect(isOtherAnswer('منشأة أخرى'), isFalse, reason: 'a different option that contains the word');
      expect(isOtherAnswer(null), isFalse);
    });
  });

  group('VALIDATION', () {
    test('a choice: «أخرى: …» passes only where it is allowed, and the options still pass', () {
      expect(validateSpecField(_one, 'لوكس', allowOther: true), isNull);
      expect(validateSpecField(_one, 'أخرى: رخام', allowOther: true), isNull);
      expect(validateSpecField(_one, 'أخرى: رخام'), isNotNull, reason: 'not allowed by default: a caller that does not ask for it is as strict as ever');
      expect(validateSpecField(_one, 'غير موجود', allowOther: true), isNotNull);
    });

    test('a bare «أخرى» (chosen, nothing written) is refused and says what to do', () {
      expect(validateSpecField(_one, kOtherOption, allowOther: true), contains('اكتب ما تقصده'));
      expect(validateSpecField(_one, 'أخرى:    ', allowOther: true), isNotNull);
    });

    test('the text has a ceiling', () {
      expect(validateSpecField(_one, otherAnswer('ا' * kOtherTextMax), allowOther: true), isNull);
      expect(validateSpecField(_one, otherAnswer('ا' * (kOtherTextMax + 1)), allowOther: true), isNotNull);
    });

    test('a multi-choice holds one «أخرى» among its options, never two', () {
      expect(validateSpecField(_many, <String>['مصعد', 'أخرى: ساونا'], allowOther: true), isNull);
      expect(validateSpecField(_many, <String>['أخرى: ساونا', 'أخرى: جيم'], allowOther: true), isNotNull);
      expect(validateSpecField(_many, <String>['مصعد', kOtherOption], allowOther: true), isNotNull);
      expect(validateSpecField(_many, <String>['مصعد', 'أخرى: ساونا']), isNotNull, reason: 'not allowed by default');
    });

    test('a question that already lists a plain «أخرى» keeps it as a good answer', () {
      expect(validateSpecField(_hasOther, 'أخرى', allowOther: true), isNull);
      expect(validateSpecField(_hasOther, 'أخرى'), isNull);
      expect(validateSpecField(_hasOther, 'أخرى: رخام', allowOther: true), isNull);
    });

    test('A REQUIRED QUESTION ANSWERED WITH A WRITTEN «أخرى» IS ANSWERED', () {
      const SpecField req = SpecField(key: 'r', label: 'النوع', kind: SpecKind.choice, options: <String>['أ'], required: true);
      expect(validateSpecField(req, null, allowOther: true), isNotNull);
      expect(validateSpecField(req, 'أخرى: ب', allowOther: true), isNull);
    });
  });

  group('THE CATALOGUES', () {
    test('project: every choice question accepts a written «أخرى» and refuses it bare', () {
      int seen = 0;
      for (final ProjectTypeSpec spec in kProjectTypes.values) {
        for (final ProjectScope scope in ProjectScope.values) {
          for (final SpecField f in fieldsFor(spec, scope)) {
            if (f.kind != SpecKind.choice) continue;
            seen++;
            final Map<String, dynamic> specs = <String, dynamic>{f.key: 'أخرى: شيء آخر'};
            expect(validateSpecField(f, specs[f.key], allowOther: true), isNull, reason: '${spec.key}/${f.key}');
          }
        }
      }
      expect(seen, greaterThan(0));
    });

    test('property, project and marketplace validators let it through; the marketplace one except for the two answers the board indexes', () {
      final property.PropertyTypeSpec pt = property.kPropertyTypes.values.firstWhere(
        (property.PropertyTypeSpec t) => property.fieldsFor(t, property.PropertyOfferType.values.first).any((SpecField f) => f.kind == SpecKind.choice),
      );
      final property.PropertyOfferType offer = property.PropertyOfferType.values.first;
      final SpecField pf = property.fieldsFor(pt, offer).firstWhere((SpecField f) => f.kind == SpecKind.choice);
      expect(property.validateSpecs(pt, offer, <String, dynamic>{pf.key: 'أخرى: شيء'}), isNot(contains('اختر من القائمة')));

      final ProjectTypeSpec jt = kProjectTypes.values.first;
      final ProjectScope scope = ProjectScope.values.first;
      final SpecField jf = fieldsFor(jt, scope).firstWhere((SpecField f) => f.kind == SpecKind.choice);
      expect(validateProjectSpecs(jt, scope, <String, dynamic>{jf.key: 'أخرى: شيء'}), isNot(contains('اختر من القائمة')));

      final listing.ListingOfferType lo = listing.ListingOfferType.values.first;
      final listing.ListingTypeSpec lt = listing.kListingTypes.values.firstWhere(
        (listing.ListingTypeSpec t) => listing.fieldsFor(t, lo).any((SpecField f) => f.kind == SpecKind.choice),
      );
      final SpecField lf = listing.fieldsFor(lt, lo).firstWhere((SpecField f) => f.kind == SpecKind.choice && listing.listingAcceptsOther(f));
      expect(listing.validateListingSpecs(lt, lo, <String, dynamic>{lf.key: 'أخرى: شيء'}), isNot(contains('اختر من القائمة')));
      // «الحالة» and «نطاق التوصيل» are folded onto enums the board filters on: an «أخرى» there would be written as nothing, so neither takes one.
      for (final String key in <String>['condition', 'deliveryScope']) {
        final SpecField folded = listing.fieldsFor(lt, lo).firstWhere((SpecField f) => f.key == key);
        expect(listing.listingAcceptsOther(folded), isFalse, reason: key);
        expect(listing.listingAnswerProblem(folded, 'أخرى: شيء'), contains('اختر من القائمة'), reason: key);
      }
    });
  });

  group('THE INPUT', () {
    Future<List<dynamic>> pump(WidgetTester tester, SpecField field, dynamic value, {bool allowOther = true}) async {
      final List<dynamic> emitted = <dynamic>[];
      tester.view.physicalSize = const Size(411 * 2.625, 914 * 2.625);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: SpecFieldInput(field: field, value: value, allowOther: allowOther, onChanged: emitted.add),
            ),
          ),
        ),
      ));
      await tester.pump();
      return emitted;
    }

    final Finder chip = find.byKey(const ValueKey<String>('spec-other-chip'));
    final Finder box = find.byKey(const ValueKey<String>('spec-other-text'));

    testWidgets('faultKind (B6 D3) keeps its old literal «أخرى» as an option, and it is NOT drawn: the fifteen others, then ONE «أخرى», '
        'the form\'s own chip', (WidgetTester tester) async {
      final SpecField fault = kProjectTypes['maintenance']!.fields.firstWhere((SpecField f) => f.key == 'faultKind');
      expect(fault.options, contains(kOtherOption), reason: 'the case this test exists for');
      await pump(tester, fault, null);
      expect(find.text(kOtherOption), findsOneWidget);
      expect(chip, findsOneWidget);
      for (final String o in fault.options.where((String o) => o != kOtherOption)) {
        expect(find.text(o), findsOneWidget, reason: o);
      }
      // the new rows show BEFORE the form's «أخرى», although they follow the literal in the list
      final double otherY = tester.getTopLeft(chip).dy;
      expect(tester.getTopLeft(find.text('شبكة ري وحديقة')).dy, lessThanOrEqualTo(otherY));
    });

    testWidgets('THE CHIP IS THE LAST ONE, only where it is asked for', (WidgetTester tester) async {
      await pump(tester, _one, null);
      expect(chip, findsOneWidget);
      expect(find.text(kOtherOption), findsOneWidget);
      await pump(tester, _one, null, allowOther: false);
      expect(chip, findsNothing, reason: 'the marketplace form is unchanged');
    });

    testWidgets('PICKING IT STORES THE BARE ANSWER AND OPENS THE BOX; TYPING STORES «أخرى: …»', (WidgetTester tester) async {
      final List<dynamic> out = await pump(tester, _one, null);
      expect(box, findsNothing);
      await tester.tap(chip);
      expect(out.last, kOtherOption);

      final List<dynamic> out2 = await pump(tester, _one, kOtherOption);
      expect(box, findsOneWidget, reason: 'a chosen «أخرى» asks what it is');
      await tester.enterText(box, 'رخام');
      expect(out2.last, 'أخرى: رخام');
    });

    testWidgets('A STORED «أخرى: …» COMES BACK ON SCREEN: the chip is picked and the box holds the words', (WidgetTester tester) async {
      await pump(tester, _one, 'أخرى: رخام');
      expect(tester.widget<ChoiceChip>(chip).selected, isTrue);
      expect(tester.widget<TextField>(box).controller!.text, 'رخام');
    });

    testWidgets('A MULTI-CHOICE KEEPS ITS OTHER ANSWERS AND REPLACES ONLY THE «أخرى» ENTRY', (WidgetTester tester) async {
      final List<dynamic> out = await pump(tester, _many, <String>['مصعد', 'أخرى: ساونا']);
      expect(tester.widget<ChoiceChip>(chip).selected, isTrue);
      await tester.enterText(box, 'جيم');
      expect(out.last, <String>['مصعد', 'أخرى: جيم']);
      await tester.tap(chip); // un-pick
      expect(out.last, <String>['مصعد']);
    });

    testWidgets('A QUESTION THAT HAS A PLAIN «أخرى» OPTION DRAWS ONE «أخرى» CHIP, and it has the box', (WidgetTester tester) async {
      await pump(tester, _hasOther, null);
      expect(find.text(kOtherOption), findsOneWidget);
      expect(chip, findsOneWidget);
    });
  });

  test('WIRED: the project, property and marketplace forms ask for it; the marketplace one for every choice but the two the board indexes', () {
    // Code only: a line commented out must not satisfy a check that it is there.
    String code(String path) => File(path).readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');
    expect(code('lib/ui/pages/request_form_page.dart'), contains('allowOther: true,'));
    expect(code('lib/ui/pages/property_form_page.dart'), contains('allowOther: true,'));
    expect(code('lib/ui/pages/listing_form_page.dart'), contains('allowOther: listingAcceptsOther(f),'));
    expect(RegExp(r'allowOther: true\)').allMatches(code('lib/data/projects/project_schema.dart')).length, 2);
    // The property and project forms' step gates are ONE function since goods E10 (`specAnswerProblem`, moved out of property_schema.dart): it asks for «أخرى» once, and both forms call it.
    expect(RegExp(r'allowOther: true\)').allMatches(code('lib/data/catalogue/spec_answer_problem.dart')).length, 1);
    expect(RegExp(r'allowOther: true\)').allMatches(code('lib/data/properties/property_schema.dart')).length, 0, reason: 'the property gate delegates; the rule has one home');
    expect(code('lib/data/properties/property_schema.dart'), contains('=> specAnswerProblem(field, value);'));
    expect(code('lib/data/projects/request_draft_rules.dart'), contains('String? problem = specAnswerProblem(field, value);'));
    // The marketplace check is the shared one for every question that takes «أخرى» since goods E12b: `specAnswerProblem` once, in the one place the goods checks go through; the two folded questions
    // get the plain choice check (`allowOther: false`) once, and the tail that re-validates a bare «أخرى» keeps its own `allowOther: true,` once. No `allowOther: other` is left, and the file no longer
    // reads the number reader (the shared check does).
    final String listing = code('lib/data/marketplace/listing_schema.dart');
    expect(RegExp(r'specAnswerProblem\(field, value\)').allMatches(listing).length, 1);
    expect(RegExp(r'allowOther: false\)').allMatches(listing).length, 1);
    expect(RegExp(r'allowOther: true,').allMatches(listing).length, 1);
    expect(RegExp(r'allowOther: other').allMatches(listing).length, 0);
    expect(listing, isNot(contains('form_number_text.dart')));
  });
}
