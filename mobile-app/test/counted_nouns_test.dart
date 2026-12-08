// منصة مقاولون — a count says its noun as Arabic counts it: «دورة مياه واحدة», «دورتا مياه», «5 دورات مياه», «11 دورة مياه» (F-sweep F29).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A property card read «1 دورات مياه» and «2 غرف»; the services search «1 نتيجة»; an ideabook «2 صورة»; the code page «بعد 5 ثانية»;
// the blocked-accounts note «2 حسابات محظورة … ينشرونه». Each printed a digit before one fixed form of the noun. They go through
// `arabicCount` now: one and two are phrases of their own, without the digit; three to ten the plural; eleven up the accusative
// singular; a hundred and up with a zero ending the singular again.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/arabic_count.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/ui/widgets/properties/property_card.dart' show propertyMetaLine;

Property _ad(Map<String, dynamic> specs, {double area = 0}) => Property.fromJson(<String, dynamic>{
      'title': 'شقة للاختبار',
      'description': 'وصف للاختبار',
      'ownerPhone': '+966500000001',
      'advertiserRole': 'owner',
      'propertyType': 'apartment',
      'offerType': 'sale',
      'offerGroup': 'sale',
      'city': 'الرياض',
      'price': 850000,
      'area': area,
      'specs': specs,
    }, id: 'p1');

void main() {
  group('a property card\'s line', () {
    test('THE WRONG PICK: one bathroom and one room are «دورة مياه واحدة» and «غرفة واحدة», not «1 دورات مياه» and «1 غرف»', () {
      final String line = propertyMetaLine(_ad(<String, dynamic>{'rooms': 1, 'bathrooms': 1}));
      expect(line, 'غرفة واحدة · دورة مياه واحدة');
      expect(line, isNot(contains('1 ')));
    });
    test('each count of rooms, bedrooms, bathrooms and floors', () {
      const Map<int, List<String>> want = <int, List<String>>{
        2: <String>['غرفتان', 'غرفتا نوم', 'دورتا مياه', 'دوران'],
        3: <String>['3 غرف', '3 غرف نوم', '3 دورات مياه', '3 أدوار'],
        10: <String>['10 غرف', '10 غرف نوم', '10 دورات مياه', '10 أدوار'],
        11: <String>['11 غرفة', '11 غرفة نوم', '11 دورة مياه', '11 دورًا'],
        100: <String>['100 غرفة', '100 غرفة نوم', '100 دورة مياه', '100 دور'],
      };
      for (final MapEntry<int, List<String>> e in want.entries) {
        final int n = e.key;
        expect(propertyMetaLine(_ad(<String, dynamic>{'rooms': n, 'bathrooms': n})), '${e.value[0]} · ${e.value[2]}', reason: 'rooms $n');
        expect(propertyMetaLine(_ad(<String, dynamic>{'bedrooms': n})), e.value[1], reason: 'bedrooms $n');
        expect(propertyMetaLine(_ad(<String, dynamic>{'floors': n})), e.value[3], reason: 'floors $n');
      }
    });
    test('a count of 0, or none, still drops out; the area follows', () {
      expect(propertyMetaLine(_ad(<String, dynamic>{'rooms': 0, 'bathrooms': 2}, area: 180)), 'دورتا مياه · 180 م²');
      expect(propertyMetaLine(_ad(<String, dynamic>{})), '');
    });
  });

  test('the other counts, each at 1, 2, 5, 11 and 100', () {
    final Map<String Function(int), List<String>> want = <String Function(int), List<String>>{
      resultsCount: <String>['نتيجة واحدة', 'نتيجتان', '5 نتائج', '11 نتيجة', '100 نتيجة'],
      photosCount: <String>['صورة واحدة', 'صورتان', '5 صور', '11 صورة', '100 صورة'],
      savedPhotosCount: <String>['صورة واحدة محفوظة', 'صورتان محفوظتان', '5 صور محفوظة', '11 صورة محفوظة', '100 صورة محفوظة'],
      ideabooksCount: <String>['دفتر واحد', 'دفتران', '5 دفاتر', '11 دفترًا', '100 دفتر'],
      secondsLeftCount: <String>['ثانية واحدة', 'ثانيتين', '5 ثوانٍ', '11 ثانية', '100 ثانية'],
    };
    for (final MapEntry<String Function(int), List<String>> e in want.entries) {
      expect(<int>[1, 2, 5, 11, 100].map(e.key).toList(), e.value);
    }
  });

  test('the blocked-accounts note: the count and the verb agree', () {
    expect(blockedAccountsNote(1), 'حساب واحد محظور — لا يظهر لك ما ينشره.');
    expect(blockedAccountsNote(2), 'حسابان محظوران — لا يظهر لك ما ينشرانه.');
    expect(blockedAccountsNote(5), '5 حسابات محظورة — لا يظهر لك ما ينشرونه.');
    expect(blockedAccountsNote(11), '11 حسابًا محظورًا — لا يظهر لك ما ينشرونه.');
  });
}
