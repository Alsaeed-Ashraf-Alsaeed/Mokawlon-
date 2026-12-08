// منصة مقاولون — «مكة المكرمة» and «الجوف» are spelled without a tatweel, here and on the server (F-sweep F03, the server's 0564).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The two places were stored as «مكـة المكرمة» and «الجـوف», a tatweel (U+0640) stretching the first letter, and every list,
// card and notice printed them so. The vocabulary now spells them bare. What an older build or an unmigrated server still
// spells stretched (a draft, a cached profile, the catalogue before the deploy) is read through the two doors that forgive
// the tatweel and nothing else: [AllCities.spelled] and [PlaceNames].
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/places.dart';

const String _tatweel = '\u0640';

PlaceNames _catalogue({required String mecca, required String jawf}) => PlaceNames.fromJson(<String, dynamic>{
      'regions': <Map<String, dynamic>>[
        <String, dynamic>{'id': 2, 'name': mecca},
        <String, dynamic>{'id': 13, 'name': jawf},
      ],
      'cities': <Map<String, dynamic>>[
        <String, dynamic>{'id': 30, 'name': mecca, 'regionId': 2, 'isRegion': true},
        <String, dynamic>{'id': 31, 'name': 'جدة', 'regionId': 2, 'isRegion': false},
        <String, dynamic>{'id': 40, 'name': jawf, 'regionId': 13, 'isRegion': true},
      ],
      'districts': <Map<String, dynamic>>[
        <String, dynamic>{'id': 300, 'cityId': 30, 'name': 'العزيزية'},
      ],
    });

void main() {
  group('the vocabulary', () {
    test('NO PLACE THE APP OFFERS is spelled with a tatweel: cities, regions, districts, centres', () {
      final List<String> names = <String>[
        ...AllCities.cities,
        ...AllCities.regions.keys,
        ...AllCities.regions.values.expand((List<String> c) => c),
        ...Districts.byCity.keys,
        ...Districts.byCity.values.expand((List<String> d) => d),
        ...PlaceCentres.byPlace.keys,
      ];
      expect(names.length, greaterThan(800), reason: 'CONTROL: the walk reaches the whole vocabulary');
      expect(names.where((String n) => n.contains(_tatweel)).toList(), isEmpty);
      for (final String bare in <String>['مكة المكرمة', 'الجوف']) {
        expect(AllCities.places, contains(bare));
        expect(AllCities.regions.keys, contains(bare), reason: '$bare is one of the 13 regions');
        expect(PlaceCentres.byPlace.keys, contains(bare), reason: '$bare keeps its map centre');
      }
      expect(Districts.of('مكة المكرمة'), isNotEmpty, reason: 'its districts are keyed by the bare name');
    });
  });

  group('AllCities.spelled: a saved city in the old spelling restores as the place it names', () {
    test('the old spelling is the bare one; the bare one is itself', () {
      expect(AllCities.spelled('مكـة المكرمة'), 'مكة المكرمة');
      expect(AllCities.spelled('الجـوف'), 'الجوف');
      expect(AllCities.spelled(' مكة المكرمة '), 'مكة المكرمة');
      expect(AllCities.spelled('الرياض'), 'الرياض');
    });
    test('WRONG PICK: without it the old spelling is no place, and the form would drop the city', () {
      expect(AllCities.isPlace('مكـة المكرمة'), isFalse);
    });
    test('the sentinel, an alias, a blank and an unknown name are still no place', () {
      for (final String? v in <String?>['الكل', 'مكه', '', null, 'أتلانتس', 'أتلانـتس']) {
        expect(AllCities.spelled(v), '', reason: '$v');
      }
    });
  });

  group('PlaceNames: either spelling of the catalogue gives the vocabulary\'s names and ids', () {
    test('a catalogue still spelled with the tatweel (a server before 0564) reads bare, and the vocabulary\'s name finds its id', () {
      final PlaceNames old = _catalogue(mecca: 'مكـة المكرمة', jawf: 'الجـوف');
      expect(old.cityName(30), 'مكة المكرمة');
      expect(old.regionName(13), 'الجوف');
      expect(old.cityId('مكة المكرمة'), 30);
      expect(old.cityId('الجوف'), 40);
      expect(old.districtId(30, 'العزيزية'), 300);
    });
    test('a bare catalogue (after 0564) finds the id of a name an older build saved stretched', () {
      final PlaceNames now = _catalogue(mecca: 'مكة المكرمة', jawf: 'الجوف');
      expect(now.cityId('مكة المكرمة'), 30);
      expect(now.cityId('مكـة المكرمة'), 30);
      expect(now.cityId('الجـوف'), 40);
      expect(now.isRegion(now.cityId('مكـة المكرمة')!), isTrue);
    });
    test('the tatweel only: an alias spelling finds nothing, as before', () {
      final PlaceNames now = _catalogue(mecca: 'مكة المكرمة', jawf: 'الجوف');
      expect(now.cityId('مكه المكرمه'), isNull);
      expect(now.cityId('جده'), isNull);
      expect(now.cityId('جدة'), 31, reason: 'CONTROL');
    });
  });
}
