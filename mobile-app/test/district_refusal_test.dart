// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// main2's parity sweep, rule 3: a district that is not the chosen city's — left from an edit whose
// city changed — went to the server as no district at all, silently. The site refuses it with
// «اختر حياً من أحياء {city}» (PropertyForm, ListingForm); both app forms now say the same.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/places.dart';

void main() {
  test('the site\'s sentence, naming the city', () {
    expect(Districts.refusal('جدة'), 'اختر حياً من أحياء جدة');
  });

  test('refused only when a district is set and is not one of the city\'s', () {
    final String city = Districts.byCity.keys.firstWhere((String c) => Districts.of(c).isNotEmpty);
    final String own = Districts.of(city).first;
    final String other = Districts.byCity.entries
        .expand((MapEntry<String, List<String>> e) => e.value)
        .firstWhere((String d) => !Districts.isDistrictOf(city, d));
    expect(Districts.refusalFor(city, own), isNull);
    expect(Districts.refusalFor(city, ' $own '), isNull, reason: 'trimmed, as the picker stores it');
    expect(Districts.refusalFor(city, ''), isNull, reason: 'no district is a choice, not a mistake');
    expect(Districts.refusalFor(city, '  '), isNull);
    expect(Districts.refusalFor(city, other), 'اختر حياً من أحياء $city');
    expect(Districts.refusalFor(' $city ', other), 'اختر حياً من أحياء $city', reason: 'the city named as picked');
  });
}
