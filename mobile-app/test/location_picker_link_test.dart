// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 10 Nov 2026: "google map link remove it" (typed while the project form was open), then "remove
// google maps link from there too" (the property form), then the same for the marketplace — whose form never
// had one. So no form asks for a pasted maps link: the pin is the location. Held here: the picker draws no link
// field at all, a link already on the value is left alone, no form passes the old switch, and the project page
// still opens a pin as well as a stored link.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/properties/location_picker.dart';

const String _linkLabel = 'رابط الموقع من الخرائط';
const String _linkHint = 'https://maps.app.goo.gl/…';

Future<PropertyLocation> _pump(WidgetTester tester, {String link = '', bool showPlaceField = false}) async {
  final PropertyLocation value = PropertyLocation(locationUrl: link);
  tester.view.physicalSize = const Size(411 * 2.625, 914 * 2.625);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Scaffold(
        body: SingleChildScrollView(
          child: PropertyLocationPicker(
            value: value,
            showPlaceField: showPlaceField,
            onRestoreCity: (String _) {},
            onChanged: (PropertyLocation _) {},
          ),
        ),
      ),
    ),
  ));
  await tester.pump();
  return value;
}

void main() {
  testWidgets('THE PICKER DRAWS NO LINK FIELD: no label, no box, with or without its place field', (WidgetTester tester) async {
    for (final bool place in <bool>[false, true]) {
      await _pump(tester, showPlaceField: place);
      expect(find.text(_linkLabel), findsNothing, reason: 'showPlaceField: $place');
      expect(find.text(_linkHint), findsNothing, reason: 'showPlaceField: $place');
    }
  });

  testWidgets('A LINK THE VALUE ALREADY CARRIES IS NOT WIPED by a picker that does not show it', (WidgetTester tester) async {
    final PropertyLocation v = await _pump(tester, link: 'https://maps.app.goo.gl/abc');
    expect(v.locationUrl, 'https://maps.app.goo.gl/abc');
    expect(find.text('https://maps.app.goo.gl/abc'), findsNothing);
  });

  test('WIRED: no form asks for a pasted link, and the project page opens the pin', () {
    // Code only: a line commented out must not satisfy a check that it is there.
    String code(String path) => File(path).readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');
    for (final String form in <String>[
      'lib/ui/pages/request_form_page.dart',
      'lib/ui/pages/property_form_page.dart',
      'lib/ui/pages/listing_form_page.dart',
      'lib/ui/widgets/properties/location_picker.dart',
    ]) {
      expect(code(form), isNot(contains(_linkLabel)), reason: form);
      expect(code(form), isNot(contains('showLinkField')), reason: form);
    }
    // The project's location (to the accepted contractor alone, 16 Nov 2026) opens the pin as well as a link, through the
    // one helper the property page uses, and the project page draws that card.
    expect(code('lib/ui/widgets/request/project_site_map_card.dart'), contains('propertyMapsUrl('));
    expect(code('lib/ui/pages/full_asked_service_page.dart'), contains('ProjectSiteMapCard('));
  });
}
