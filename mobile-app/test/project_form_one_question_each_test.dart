// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The project form asks each fact once, and nothing that cannot apply (pathwalk F05, 22 Nov 2026; the owner: «fix
// it»). The walk of «بناء عظم» met «نوع المبنى» and «نوع العقار», «نطاق التعاقد» and «توريد المواد» (which could
// contradict), «مسكون حالياً» asked of a building not yet built, and «عدد الأسقف» beside «عدد الأدوار المشمولة». The
// pairs, the types and the scopes are NAMED here, not read from the catalogue's own lists, so a list that drifts fails.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/data/projects/request_draft_rules.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _draftKey = 'requestFormDraft|$_phone';
const String _restored = 'استعدنا مسودة طلبك غير المنشور';

/// The two contracts whose names say who supplies the materials: «توريد وتنفيذ» and «مصنعية فقط».
const List<ProjectScope> _scopesThatSaySupplier = <ProjectScope>[ProjectScope.supplyAndInstall, ProjectScope.labourOnly];

/// One fact, two questions: a type's own question (left) and the shared one it makes a repeat (right).
const List<(String, String)> _sameFact = <(String, String)>[
  ('buildingSubType', 'propertyKind'), // «نوع المبنى» / «نوع العقار»
  ('slabsCount', 'floors'), // «عدد الأسقف» / «عدد الأدوار المشمولة»
  ('finishLevel', 'materialGrade'), // «مستوى التشطيب» / «مستوى المواد المطلوب»
  ('facadeAreaM2', 'builtArea'), // «مساحة الواجهة» / «المساحة المشمولة بالعمل»
  ('gardenAreaM2', 'builtArea'), // «مساحة الحديقة»
  ('poolAreaM2', 'builtArea'), // «مساحة المسبح»
];

List<String> _asked(ProjectTypeSpec t, ProjectScope s) => fieldsFor(t, s).map((SpecField f) => f.key).toList();

void main() {
  group('ONE FACT, ONE QUESTION, in every form', () {
    test('no form asks one fact twice, and no two of its questions share a label', () {
      int forms = 0;
      for (final ProjectTypeSpec t in kProjectTypes.values) {
        for (final ProjectScope s in t.scopes) {
          forms++;
          final List<SpecField> fields = fieldsFor(t, s);
          final List<String> asked = fields.map((SpecField f) => f.key).toList();
          for (final (String own, String shared) in _sameFact) {
            expect(asked.contains(own) && asked.contains(shared), isFalse,
                reason: '${t.key}/${s.name} asks $own and $shared, one fact twice');
          }
          final List<String> labels = fields.map((SpecField f) => f.label.trim()).toList();
          expect(labels.toSet().length, labels.length,
              reason: '${t.key}/${s.name}: two questions read the same: $labels');
        }
      }
      expect(forms, greaterThan(150), reason: 'the walk over the catalogue read almost nothing');
    });

    test('«توريد المواد» is never asked under a contract whose name already says it; a maintenance contract still asks it', () {
      expect(kScopesNamingTheSupplier, _scopesThatSaySupplier);
      int stillAsked = 0;
      for (final ProjectTypeSpec t in kProjectTypes.values) {
        for (final ProjectScope s in t.scopes) {
          if (_scopesThatSaySupplier.contains(s)) {
            expect(_asked(t, s), isNot(contains('materialsBy')), reason: '${t.key}/${s.name}');
            expect(requestSpecsToSend(t, s, <String, dynamic>{'materialsBy': 'على المالك بالكامل'}), isEmpty,
                reason: '${t.key}/${s.name}: an answer left in the form from another scope still goes');
          } else if (s == ProjectScope.maintenanceContract && _asked(t, s).contains('materialsBy')) {
            stillAsked++;
          }
        }
      }
      // A maintenance contract names no supplier of its parts: the types whose list asks it still do (the systems).
      expect(_asked(kProjectTypes['cctv']!, ProjectScope.maintenanceContract), contains('materialsBy'));
      expect(_asked(kProjectTypes['cctv']!, ProjectScope.supplyAndInstall), isNot(contains('materialsBy')));
      expect(stillAsked, greaterThan(0));
      // The scope question itself is the one kept: every type still offers at least one scope.
      for (final ProjectTypeSpec t in kProjectTypes.values) {
        expect(t.scopes, isNotEmpty, reason: t.key);
      }
    });

    test('a building not yet built is never asked whether anyone lives in it', () {
      // «حالة العقار»: تحت الإنشاء، جديد غير مسكون، مسكون حالياً، مغلق، قديم يحتاج ترميم. None of it is true of a plot
      // with no building on it, or of a building the project itself puts up.
      for (final String key in <String>['structure', 'turnkey', 'sitework']) {
        final ProjectTypeSpec t = kProjectTypes[key]!;
        for (final ProjectScope s in t.scopes) {
          expect(_asked(t, s), isNot(contains('propertyStatus')), reason: '$key/${s.name}');
        }
      }
      // A standing building still says it (an extension on a lived-in house, a façade, a finishing job).
      for (final String key in <String>['extension', 'facade', 'finishing', 'renovation']) {
        expect(_asked(kProjectTypes[key]!, ProjectScope.supplyAndInstall), contains('propertyStatus'), reason: key);
      }
    });

    test('a lift is not asked whether there is a lift, nor which one floor the work is on', () {
      final ProjectTypeSpec t = kProjectTypes['elevators']!;
      for (final ProjectScope s in t.scopes) {
        expect(_asked(t, s), isNot(anyElement(isIn(<String>['hasElevator', 'floorLevel']))), reason: s.name);
        expect(_asked(t, s), contains('floors'), reason: '${s.name}: how many floors the lift serves');
      }
    });

    test('every type that asks «نوع المبنى» asks it instead of «نوع العقار», and requires it as that one was', () {
      const List<String> building = <String>['structure', 'turnkey', 'designSupervision', 'siteSupervision', 'soilTesting'];
      expect(<String>[
        for (final ProjectTypeSpec t in kProjectTypes.values)
          if (t.fields.any((SpecField f) => f.key == 'buildingSubType')) t.key,
      ], unorderedEquals(building));
      for (final String key in building) {
        final ProjectTypeSpec t = kProjectTypes[key]!;
        final SpecField ask = t.fields.firstWhere((SpecField f) => f.key == 'buildingSubType');
        expect(ask.required, isTrue, reason: key);
        for (final ProjectScope s in t.scopes) {
          expect(_asked(t, s), isNot(contains('propertyKind')), reason: '$key/${s.name}');
          // Everything else on the first step answered: the building is what it still asks.
          final Map<String, dynamic> rest = <String, dynamic>{
            for (final SpecField f in sectionsFor(t, s).first.fields)
              if (f.key != 'buildingSubType' && f.required) f.key: f.options.isEmpty ? 'نص' : f.options.first,
          };
          expect(validateProjectSpecsSection(t, s, rest, 0), 'اختر نوع المبنى', reason: '$key/${s.name}');
          expect(validateProjectSpecsSection(t, s, <String, dynamic>{...rest, 'buildingSubType': ask.options.first}, 0),
              isNull, reason: '$key/${s.name}');
        }
      }
    });
  });

  group('«بناء عظم» as the walk saw it, in the real form', () {
    late String? wasPhone;
    setUp(() {
      wasPhone = userPhone;
      userPhone = _phone;
    });
    tearDown(() => userPhone = wasPhone);

    Future<void> pumpStructure(WidgetTester tester, ProjectScope scope) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      final UsersCubit users = UsersCubit();
      addTearDown(users.close);
      final UserModel user = UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'سلطان', 'location': 'الرياض'});
      // Every required answer given, so «التالي» walks to the contract step.
      SharedPreferences.setMockInitialValues(<String, Object>{
        _draftKey: jsonEncode(<String, dynamic>{
          'savedAt': DateTime.now().toString(), 'typeKey': 'structure', 'scope': scope.name,
          'specs': <String, dynamic>{
            'buildingSubType': 'فيلا أو قصر مستقل', 'accessRoad': 'شارع فرعي', 'startWindow': 'خلال شهر',
          },
          'city': 'الرياض', 'locationUrl': '', 'budgetMin': '200000', 'budgetMax': '400000',
          'services': kProjectTypes['structure']!.trades, 'isUrgent': false, 'details': 'بناء عظم لفيلا من دورين وملحق في الرياض',
          'images': <dynamic>[], 'inspiration': <dynamic>[],
        }),
      });
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(home: RequestFormPage(cubit: users, user: user)),
      ));
      await tester.pumpAndSettle();
      expect(find.text(_restored), findsOneWidget, reason: 'the draft was not offered back, or this proves nothing');
    }

    Finder question(ProjectScope scope, String key) => find.byKey(ValueKey<String>('structure|${scope.name}|$key'));

    Future<void> next(WidgetTester tester, int to) async {
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
      expect(find.textContaining('الخطوة $to من 6'), findsOneWidget, reason: 'step $to not reached');
    }

    for (final ProjectScope scope in _scopesThatSaySupplier) {
      testWidgets('${scope.name}: «نوع المبنى» and «عدد الأسقف» asked; «نوع العقار», «حالة العقار», «عدد الأدوار المشمولة» '
          'and «توريد المواد» not', (WidgetTester tester) async {
        await pumpStructure(tester, scope);
        expect(find.text('نطاق التعاقد'), findsOneWidget, reason: 'the contract is still asked, on the first step');
        await next(tester, 2);
        // The step is one scroll that builds every question (`_stepBody`), and its last shared one is drawn: the
        // absences below are read over the whole step, not over the part in view.
        for (final String key in <String>['buildingSubType', 'slabsCount', 'builtArea', 'decisionMaker']) {
          expect(question(scope, key), findsOneWidget, reason: key);
        }
        for (final String key in <String>['propertyKind', 'propertyStatus', 'floors']) {
          expect(question(scope, key), findsNothing, reason: key);
        }
        expect(find.text('نوع العقار'), findsNothing);
        expect(find.text('حالة العقار'), findsNothing);
        await next(tester, 3);
        await next(tester, 4);
        await next(tester, 5);
        expect(question(scope, 'materialGrade'), findsOneWidget, reason: 'the contract step drew nothing?');
        expect(question(scope, 'paymentPreference'), findsOneWidget);
        expect(question(scope, 'materialsBy'), findsNothing);
        expect(find.text('توريد المواد'), findsNothing);
      });
    }
  });
}
