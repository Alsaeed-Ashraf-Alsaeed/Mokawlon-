// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// ARABIC COUNTS PAST A HUNDRED (rating's note, 15 Nov 2026: arabicCounted gave «100 تقييمًا», with no rule for the hundreds).
// The last two digits decide, as when the number is read out: 03-10 take the plural, 11-99 the accusative singular, and 00-02
// the plain singular, whose tanween goes («100 تقييم», «101 خطأ»). Below a hundred nothing changes.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/notifications/arabic_relative_time.dart';
import 'package:real_state/ui/widgets/profile/profile_rating_card.dart' show ratingsCounted;
import 'package:real_state/ui/widgets/project_card.dart' show offersCountLabel;
import 'package:real_state/ui/widgets/request/reputation_badge.dart' show kRatingCountForms;

Map<int, String> _counted(List<int> ns, List<String> forms) => <int, String>{for (final int n in ns) n: arabicCounted(n, forms)};

void main() {
  group('below a hundred, as before', () {
    test('a word with tanween', () {
      expect(_counted(<int>[1, 2, 3, 10, 11, 99], kRatingCountForms), <int, String>{
        1: 'تقييم واحد', 2: 'تقييمان', 3: '3 تقييمات', 10: '10 تقييمات', 11: '11 تقييمًا', 99: '99 تقييمًا', //
      });
    });

    test('a word without', () {
      expect(_counted(<int>[1, 2, 5, 15], arabicHourForms), <int, String>{1: 'ساعة', 2: 'ساعتين', 5: '5 ساعات', 15: '15 ساعة'});
    });
  });

  group('past a hundred, the last two digits decide', () {
    test('ratings', () {
      expect(_counted(<int>[100, 101, 102, 103, 110, 111, 199, 200, 1000, 1003, 1011, 1234], kRatingCountForms), <int, String>{
        100: '100 تقييم', 101: '101 تقييم', 102: '102 تقييم', 103: '103 تقييمات', 110: '110 تقييمات', 111: '111 تقييمًا', //
        199: '199 تقييمًا', 200: '200 تقييم', 1000: '1000 تقييم', 1003: '1003 تقييمات', 1011: '1011 تقييمًا', 1234: '1234 تقييمًا',
      });
    });

    test('the tanween goes whichever way it is written, and only the tanween', () {
      expect(arabicCounted(100, arabicDayForms), '100 يوم');
      expect(<String>[offersCountLabel(100), offersCountLabel(105), offersCountLabel(150)], <String>['100 عرض', '105 عروض', '150 عرضًا']);
      // The mistakes count on the request form: the fathatan over a hamza, with no alif.
      expect(arabicCounted(101, const <String>['خطأ', 'خطآن', 'أخطاء', 'خطأً']), '101 خطأ');
      // The fathatan written after the alif.
      expect(arabicCounted(200, const <String>['عرض', 'عرضان', 'عروض', 'عرضاً']), '200 عرض');
    });

    test('a word with no tanween stays whole', () {
      expect(_counted(<int>[100, 102, 103, 120], arabicHourForms),
          <int, String>{100: '100 ساعة', 102: '102 ساعة', 103: '103 ساعات', 120: '120 ساعة'});
    });
  });

  test('zero takes the plain singular too', () {
    expect(<String>[arabicCounted(0, kRatingCountForms), arabicCounted(0, arabicHourForms)], <String>['0 تقييم', '0 ساعة']);
  });

  test("counts ratings exactly as rating's ratingsCounted does, from 0 to 1200", () {
    final List<int> differ = <int>[
      for (int n = 0; n <= 1200; n++)
        if (arabicCounted(n, kRatingCountForms) != ratingsCounted(n)) n,
    ];
    expect(differ, isEmpty);
  });
}
