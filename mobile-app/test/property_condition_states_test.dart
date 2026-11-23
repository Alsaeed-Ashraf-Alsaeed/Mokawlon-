// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «حالة العقار» OFFERS ONLY THE STATES THAT CAN APPLY (pathwalk F26; owner, 23 Nov 2026: «17-fix it»). On an apartment the form
// offered «جديد · مستعمل · تحت الإنشاء · عظم» while the category row above it already had «قيد الإنشاء» (with «مشروع على
// الخارطة» and «عظم (هيكل إنشائي)» as types of their own): the same question twice, with answers that could disagree. A built
// thing is new or used; a thing still being built is posted under its category. The retired words stay in the field's options
// (append-only: the server checks an answer against them), so an advert that already holds one keeps and draws it.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/data/properties/type_filters.dart';
import 'package:real_state/ui/widgets/properties/spec_field_input.dart';

const List<String> _applicable = <String>['جديد', 'مستعمل'];
const List<String> _overlap = <String>['تحت الإنشاء', 'عظم'];

Iterable<MapEntry<PropertyTypeSpec, SpecField>> _conditions() sync* {
  for (final PropertyTypeSpec spec in kPropertyTypes.values) {
    for (final SpecField f in spec.fields) {
      if (f.key == 'condition') yield MapEntry<PropertyTypeSpec, SpecField>(spec, f);
    }
  }
}

Widget _host(Widget child) => ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: child)),
      ),
    );

void main() {
  test('CONTROL: the catalogue has types that ask «حالة العقار», in every built group but the one under construction', () {
    final Set<PropertyGroup> groups = <PropertyGroup>{for (final MapEntry<PropertyTypeSpec, SpecField> e in _conditions()) e.key.group};
    expect(_conditions().length, greaterThan(20));
    expect(groups, containsAll(<PropertyGroup>[PropertyGroup.residential, PropertyGroup.commercial, PropertyGroup.leisure]));
    expect(groups, isNot(contains(PropertyGroup.underConstruction)), reason: 'a project on plan and a shell are never asked it');
  });

  test('every type that asks it offers «جديد» and «مستعمل» and nothing the category row says', () {
    for (final MapEntry<PropertyTypeSpec, SpecField> e in _conditions()) {
      final List<String> offered = <String>[for (final String o in e.value.options) if (!e.value.retired.contains(o)) o];
      expect(offered, _applicable, reason: '${e.key.key} offers $offered');
      for (final String word in _overlap) {
        expect(offered, isNot(contains(word)), reason: '${e.key.key} still offers «$word», which «قيد الإنشاء» says');
      }
    }
  });

  test('the options themselves are untouched (append-only; the server checks an answer against them), and a stored «عظم» still '
      'validates', () {
    for (final MapEntry<PropertyTypeSpec, SpecField> e in _conditions()) {
      expect(e.value.options, <String>['جديد', 'مستعمل', 'تحت الإنشاء', 'عظم'], reason: e.key.key);
      expect(e.value.retired, _overlap, reason: e.key.key);
      expect(validateSpecField(e.value, 'عظم'), isNull, reason: '${e.key.key}: an advert that holds it must still save');
    }
  });

  test('the types under construction ask no condition at all, as before', () {
    for (final PropertyTypeSpec spec in typesInGroup(PropertyGroup.underConstruction)) {
      expect(spec.fields.where((SpecField f) => f.key == 'condition'), isEmpty, reason: spec.key);
    }
  });

  test('the board\'s filter offers only the states that can apply too', () {
    int offered = 0;
    for (final MapEntry<PropertyTypeSpec, SpecField> e in _conditions()) {
      for (final PropertyOfferGroup group in <PropertyOfferGroup>[PropertyOfferGroup.sale, PropertyOfferGroup.rent]) {
        final TypeFilter? filter = typeFilterOf(e.key.key, group, 'condition');
        if (filter == null) continue;
        offered++;
        expect(filter.options, _applicable, reason: '${e.key.key} under ${group.name}');
      }
    }
    expect(offered, greaterThan(5), reason: 'CONTROL: some types do filter by it');
  });

  testWidgets('the form draws chips «جديد» and «مستعمل» (and the reserved «أخرى») for an apartment, not «تحت الإنشاء» or «عظم»',
      (WidgetTester tester) async {
    final SpecField condition = kPropertyTypes['apartment']!.fields.firstWhere((SpecField f) => f.key == 'condition');
    await tester.pumpWidget(_host(SpecFieldInput(field: condition, value: null, onChanged: (_) {}, allowOther: true)));
    expect(find.text('جديد'), findsOneWidget, reason: 'CONTROL: the chips are drawn');
    expect(find.text('مستعمل'), findsOneWidget);
    expect(find.text('تحت الإنشاء'), findsNothing);
    expect(find.text('عظم'), findsNothing);
    // An advert that already holds one: the answer stays on screen, so it can be seen and changed.
    await tester.pumpWidget(_host(SpecFieldInput(key: UniqueKey(), field: condition, value: 'عظم', onChanged: (_) {}, allowOther: true)));
    expect(find.text('عظم'), findsOneWidget);
    expect(find.text('تحت الإنشاء'), findsNothing);
  });
}
