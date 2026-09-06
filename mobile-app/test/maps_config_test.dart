import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/properties/maps_config.dart';

/// The map URL is built by hand from a token and a coordinate pair, and both
/// of the mistakes available here are silent: a swapped pair renders the
/// Arabian Sea rather than an error, and a pin outside the Kingdom is refused
/// by `firestore.rules` long after the UI accepted it.
void main() {
  test('the pin goes in longitude-first, the way Mapbox reads it', () {
    final String url = MapsConfig.staticMapUrl(lat: 24.7136, lng: 46.6753);
    expect(url, contains('pin-l+2E7D32(46.6753,24.7136)'),
        reason: 'lng,lat — swapping them lands the pin in the sea');
    expect(url, contains('/46.6753,24.7136,15,0/'),
        reason: 'the camera centre is longitude-first too');
  });

  test('an unconfigured build asks for nothing', () {
    // Guards the shape of the guard: every caller checks `configured` before
    // drawing, and this is what makes a missing token render nothing rather
    // than a broken image.
    expect(MapsConfig.staticMapUrl(lat: 24.7, lng: 46.6).isEmpty,
        !MapsConfig.configured);
  });

  group('the Kingdom bounds, mirrored in firestore.rules', () {
    test('Riyadh is inside', () {
      expect(MapsConfig.insideKingdom(24.7136, 46.6753), isTrue);
    });
    test('a null pin is not a pin', () {
      expect(MapsConfig.insideKingdom(null, 46.6753), isFalse);
      expect(MapsConfig.insideKingdom(24.7136, null), isFalse);
    });
    test('Cairo is refused', () {
      expect(MapsConfig.insideKingdom(30.0444, 31.2357), isFalse);
    });
    test('the edges are inclusive, exactly as the rules read them', () {
      expect(MapsConfig.insideKingdom(15, 34), isTrue);
      expect(MapsConfig.insideKingdom(33, 56), isTrue);
      expect(MapsConfig.insideKingdom(14.99, 46), isFalse);
      expect(MapsConfig.insideKingdom(24, 56.01), isFalse);
    });
  });
}
