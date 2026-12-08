// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PILL OF `CustomField` (goods plan B4; PLAN.md §3.3: «a visible pill at the field's end, drawn when the field is empty too (never `prefixText`)»). `CustomField` is shared with the property form, the project form, the
// sponsored-ad form and the sheets: the pill is an OPTION of it that defaults to nothing, so what those forms draw is what they always drew. Held three ways: the field's own decoration with and without a pill; the pill
// drawn while the field is empty and unfocused (which `prefixText` is not); and no file but the goods form passes one.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/custom_textformfield.dart';

Future<InputDecoration> _decoration(WidgetTester tester, CustomField field) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(800, 2600),
    builder: (BuildContext context, Widget? _) => MaterialApp(home: Scaffold(body: Center(child: field))),
  ));
  await tester.pump();
  return tester.widget<TextField>(find.byType(TextField)).decoration!;
}

void main() {
  testWidgets('WITHOUT A PILL the field is what it always was: the prefix text and icon are the caller\'s, and there is no suffix at all', (WidgetTester tester) async {
    final InputDecoration d = await _decoration(
      tester,
      CustomField(controller: TextEditingController(), hint: 'مثال', onTap: () {}, perText: 'ريال', icon: const Icon(Icons.search)),
    );
    expect(d.prefixText, 'ريال');
    expect(d.prefixIcon, isA<Icon>());
    expect(d.suffixIcon, isNull);
    expect(d.suffixIconConstraints, isNull);
    expect(find.byKey(const ValueKey<String>('field-pill')), findsNothing);
  });

  testWidgets('WITH A PILL it is drawn while the field is EMPTY and has no focus, where the same words as `prefixText` are not', (WidgetTester tester) async {
    final TextEditingController empty = TextEditingController();
    final InputDecoration d = await _decoration(tester, CustomField(controller: empty, hint: 'مثال', onTap: () {}, pill: 'ريال / طن'));
    expect(empty.text, '');
    expect(d.prefixText, isNull, reason: 'the unit is not a prefix: Flutter hides a prefix until the field has text or focus');
    expect(d.suffixIcon, isNotNull);
    expect(find.byKey(const ValueKey<String>('field-pill')), findsOneWidget);
    expect(find.text('ريال / طن'), findsOneWidget);
    expect(tester.widget<EditableText>(find.byType(EditableText)).focusNode.hasFocus, isFalse, reason: 'nothing was tapped: the pill is there without focus');
  });

  testWidgets('A FIELD WITH ONLY `perText` HIDES ITS UNIT WHILE EMPTY — the defect the pill is for (control)', (WidgetTester tester) async {
    await _decoration(tester, CustomField(controller: TextEditingController(), hint: 'مثال', onTap: () {}, perText: 'طن'));
    final Finder prefix = find.text('طن');
    expect(prefix, findsOneWidget);
    final Finder opacity = find.ancestor(of: prefix, matching: find.byType(AnimatedOpacity));
    expect(tester.widget<AnimatedOpacity>(opacity.first).opacity, 0.0, reason: 'a prefix text of an empty, unfocused field is drawn at opacity 0');
  });

  test('NO FILE BUT THE GOODS FORM AND THE GOODS DEAL DIALOG PASSES A PILL: the property form, the project form, the sponsored-ad form and the sheets are as they were', () {
    final List<String> asked = <String>[];
    int scanned = 0;
    for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
      if (f is! File || !f.path.endsWith('.dart')) continue;
      scanned++;
      final String src = f.readAsStringSync();
      if (!src.contains('CustomField(')) continue;
      asked.add(f.path);
      // The goods form's unit, and the same unit on the seller's amount box in the deal dialog (goods PT2a): both a good's.
      if (f.path.endsWith('lib/ui/pages/listing_form_page.dart') || f.path.endsWith('lib/ui/widgets/custom_textformfield.dart') ||
          f.path.endsWith('lib/ui/widgets/chat/deal_strip.dart')) {
        continue;
      }
      expect(RegExp(r'\bpill\s*:').hasMatch(src), isFalse, reason: '${f.path} gives a CustomField a pill');
    }
    expect(scanned, greaterThan(100), reason: 'the scan read the app');
    expect(asked, containsAll(<String>[
      'lib/ui/pages/property_form_page.dart',
      'lib/ui/pages/request_form_page.dart',
      'lib/ui/pages/sponsored_ad_form_page.dart',
      'lib/ui/pages/listing_form_page.dart',
    ]), reason: 'the forms this holds unchanged are the ones that use the field');
  });
}
