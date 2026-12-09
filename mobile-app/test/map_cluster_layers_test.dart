// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The map's clusters are drawn above the basemap's names, and a name yields to a cluster's count (pathwalk W8-2, the
// WALK-8 device walk of 9 Dec 2026: at the Kingdom zoom «الرياض» and «بريدة» sat on their cluster circles and hid the
// counts). The three layers were in Standard's `top` slot, which is behind the place labels. What is held here is what
// the style is handed: no slot on any of the three, the count taking part in placement with room around it as wide as
// its largest circle, and the count still always drawn. Whether the renderer then draws it so is a device question:
// checked on «Mokawlon iPhone 2» with this build (STATE.txt, W8-2).
import 'package:flutter_test/flutter_test.dart';
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart' hide Settings, Size;
import 'package:real_state/ui/pages/properties_map_page.dart';

void main() {
  final CircleLayer circle = propertyClusterLayer(id: 'c', sourceId: 'src');
  final SymbolLayer count = propertyClusterCountLayer(id: 'n', sourceId: 'src');
  final CircleLayer dot = propertyPointLayer(id: 'd', sourceId: 'src');

  test('no slot on the circle, the count or the dot: in `top` a city name is drawn over them', () {
    expect(circle.slot, isNull, reason: 'the cluster circle under «الرياض»');
    expect(count.slot, isNull, reason: 'the count under «الرياض»: placed after the names, so no name yields to it');
    expect(dot.slot, isNull, reason: 'the loose dot under a place name');
  });

  test('the count takes part in placement, so a name that meets it is left out, and the count itself always draws', () {
    expect(count.textIgnorePlacement, isFalse, reason: 'a count that ignores placement reserves nothing: the name is drawn across it');
    expect(count.textAllowOverlap, isTrue, reason: 'a count dropped for meeting a card or a name leaves a bare circle');
  });

  test('the room the count keeps covers its whole circle: wider than the largest radius and stroke, less the text', () {
    // The circle's radius by hand, from the step expression: 18, 22 from 10, 27 from 25; the largest is 27.
    expect(circle.circleRadiusExpression, <Object>[
      'step',
      <Object>['get', 'point_count'],
      18.0,
      10,
      22.0,
      25,
      27.0,
    ]);
    expect(circle.circleStrokeWidth, 3);
    // The count's text at size 13 is at least ~7 pixels high each side of its centre, so 7 + padding must reach the
    // largest circle's edge, 27 + 3 = 30, by hand.
    expect(count.textSize, 13);
    expect(count.textPadding, isNotNull);
    expect(7 + count.textPadding!, greaterThanOrEqualTo(27 + 3), reason: 'a name may still be drawn on the circle\'s rim');
    expect(count.textPaddingExpression, isNull, reason: 'text-padding is zoom-only in the style spec: a per-count expression is refused');
  });

  test('the three filters: clusters for the circle and the count, loose pins for the dot', () {
    expect(circle.filter, <Object>['has', 'point_count']);
    expect(count.filter, <Object>['has', 'point_count']);
    expect(dot.filter, <Object>[
      '!',
      <Object>['has', 'point_count'],
    ]);
    expect(count.textFieldExpression, <Object>['get', 'point_count_abbreviated']);
    expect(count.textFont, <String>['Open Sans Regular', 'Arial Unicode MS Regular'],
        reason: 'a font Standard\'s glyphs do not hold draws no text at all');
  });
}
