// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 10 Nov 2026: "google map link remove it" (typed while the project form was open). The pasted
// maps link is gone from the project and the property forms ("remove google maps link from there too"); the
// marketplace form keeps it. Held here: the picker
// draws the link field only when asked, a link already on the value is left alone, and the project form is the
// one that asks for it gone.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/properties/location_picker.dart';

const String _linkLabel = 'رابط الموقع من الخرائط';

Future<PropertyLocation> _pump(WidgetTester tester, {required bool showLinkField, String link = ''}) async {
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
            showPlaceField: false,
            showLinkField: showLinkField,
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
  testWidgets('THE LINK FIELD IS THERE BY DEFAULT: the property and marketplace forms keep it', (WidgetTester tester) async {
    await _pump(tester, showLinkField: true);
    expect(find.text(_linkLabel), findsOneWidget);
    expect(find.text('https://maps.app.goo.gl/…'), findsOneWidget);
  });

  testWidgets('ASKED NOT TO, IT IS NOT DRAWN: no label, no field', (WidgetTester tester) async {
    await _pump(tester, showLinkField: false);
    expect(find.text(_linkLabel), findsNothing);
    expect(find.text('https://maps.app.goo.gl/…'), findsNothing);
  });

  testWidgets('A LINK THE VALUE ALREADY CARRIES IS NOT WIPED by a picker that does not show it', (WidgetTester tester) async {
    final PropertyLocation v = await _pump(tester, showLinkField: false, link: 'https://maps.app.goo.gl/abc');
    expect(v.locationUrl, 'https://maps.app.goo.gl/abc');
  });

  test('WIRED: the project and property forms ask for it gone; the marketplace form does not', () {
    // Code only: a line commented out must not satisfy a check that it is there.
    String code(String path) => File(path).readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');
    expect(code('lib/ui/pages/request_form_page.dart'), contains('showLinkField: false'));
    expect(code('lib/ui/pages/property_form_page.dart'), contains('showLinkField: false'));
    expect(code('lib/ui/pages/listing_form_page.dart'), isNot(contains('showLinkField')));
    // The detail page opens the pin as well as a link, through the one helper the property page uses.
    expect(code('lib/ui/pages/full_asked_service_page.dart'), contains('propertyMapsUrl('));
  });
}
