// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The words a sponsored advert says about itself, held by value (the owner, 25 Nov 2026, first-hand, pathwalk items 37 to 39):
//   38  the price: a plain number is said as the app's other prices are — grouped digits and «ريال» — and the author's own words are left alone;
//   37  the advertiser: the display name the API gives, «أحد المستخدمين» only for an account with none;
//   39  the run: an advert with no run yet asks the moderator for one, one that holds a run does not.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/property_model.dart' show kNoPersonName;
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/ui/widgets/sponsored/ad_price.dart';

SponsoredAd _ad({String name = '', String expiresAt = ''}) => SponsoredAd(
      id: 'a', title: 't', details: 'd', publisherPhone: '', publisherName: name, date: '2026-10-01 10:00:00.000000', expiresAt: expiresAt);

void main() {
  group('38: the price says «ريال» when it is a plain number', () {
    for (final (String typed, String said) in <(String, String)>[
      ('25', '25 ريال'),
      ('5000', '5,000 ريال'),
      ('  5000  ', '5,000 ريال'),
      ('1250000', '1,250,000 ريال'),
      ('5,000', '5,000 ريال'),
      ('5.000.000', '5,000,000 ريال'),
      ('1.5', '1.5 ريال'),
      ('2.5', '2.5 ريال'),
      // A thousand written with a dot (one dot, then exactly three digits) is a thousands mark: its digits stay as typed, because the number
      // `parseLoosePrice` reads from «1.500» is 1.5, a thousand times less than the author wrote.
      ('1.500', '1.500 ريال'),
      ('2.500', '2.500 ريال'),
      ('10.000', '10.000 ريال'),
      ('5.000', '5.000 ريال'),
      ('٢٫٥٠٠', '٢٫٥٠٠ ريال'),
      // Five digits before the dot cannot be one thousands group: that is a decimal, said from its number.
      ('12345.678', '12,345.678 ريال'),
      // Arabic-Indic and Eastern Arabic digits, as a Saudi keyboard types them: said in the Latin digits the property price uses.
      ('٢٥', '25 ريال'),
      ('٥٠٠٠', '5,000 ريال'),
      ('٥٬٠٠٠', '5,000 ريال'),
      ('۱۲۵۰', '1,250 ريال'),
    ]) {
      test("'$typed' → «$said»", () => expect(adPriceLabel(typed), said));
    }

    // More than 15 digits cannot be redrawn from a double: the last digits would change («12345678901234567890» → «…567,000») or the number would
    // come out in exponent form («1.2345678901234568e+24»). The digits stay as typed.
    for (final (String typed, String said) in <(String, String)>[
      ('123456789012345', '123,456,789,012,345 ريال'),
      ('1234567890123456', '1234567890123456 ريال'),
      ('12345678901234567890', '12345678901234567890 ريال'),
      ('1234567890123456789012345', '1234567890123456789012345 ريال'),
      ('٢٠٠٠٠٠٠٠٠٠٠٠٠٠٠٠٠', '٢٠٠٠٠٠٠٠٠٠٠٠٠٠٠٠٠ ريال'),
    ]) {
      test("more than 15 digits stay as typed: '$typed' → «$said»", () => expect(adPriceLabel(typed), said));
    }

    for (final String words in <String>[
      'حسب الاتفاق',
      'قابل للتفاوض',
      '٥٠٠٠ ريال قابل للتفاوض',
      '5000 ريال',
      '5000 ر.س',
      '500 للمتر',
      'من 500 إلى 1000',
      '12 000',
      '0',
      '1.2.3',
    ]) {
      test("the author's own words stay as typed: '$words'", () => expect(adPriceLabel(words), words));
    }

    test('nothing is nothing', () {
      expect(adPriceLabel(''), '');
      expect(adPriceLabel('   '), '');
    });
  });

  group('37: the advertiser is named', () {
    test('by the display name the API gives, trimmed', () {
      expect(_ad(name: 'مؤسسة النور').publisherLabel, 'مؤسسة النور');
      expect(_ad(name: '  مؤسسة النور ').publisherLabel, 'مؤسسة النور');
    });

    test('«أحد المستخدمين» only for an account with no name', () {
      expect(_ad().publisherLabel, kNoPersonName);
      expect(_ad(name: '   ').publisherLabel, 'أحد المستخدمين');
    });
  });

  group('39: the run is asked of the moderator only where the approval gives one', () {
    test('no run held (a first approval, or a renewal): asked', () {
      expect(_ad().awaitsItsRun, isTrue);
      expect(_ad(expiresAt: '  ').awaitsItsRun, isTrue);
    });

    test('a run held, still going or ended: not asked, the server keeps it', () {
      expect(_ad(expiresAt: '2999-01-01 00:00:00.000000').awaitsItsRun, isFalse);
      expect(_ad(expiresAt: '2000-01-01 00:00:00.000000').awaitsItsRun, isFalse);
    });
  });
}
