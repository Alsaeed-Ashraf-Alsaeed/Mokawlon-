// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

import 'arabic_text.dart';

/// Country dial codes for the phone-number fields.
///
/// The app previously hardcoded a single prefix at every call site, which is
/// how the login screen ended up building `+39` (Italy) numbers while signup
/// stored `+966` — registered users could not log in at all. Every screen now
/// reads from this one list instead.
///
/// Arabic names, because the app is Arabic-first. Gulf and wider Arab states
/// are surfaced first by [Countries.preferred] since they are the realistic
/// audience; the full list stays available and searchable behind that.
class Country {
  const Country(this.iso, this.dialCode, this.nameAr, this.flag);

  /// ISO 3166-1 alpha-2, used as the stable identifier we persist.
  final String iso;

  /// Includes the leading `+`.
  final String dialCode;

  final String nameAr;

  /// Emoji flag — renders without bundling any image assets.
  final String flag;

  /// Digits only, e.g. `966`.
  String get dialDigits => dialCode.replaceAll('+', '');

  /// The phone field's hint for this country. Behind +966 the Saudi mobile shape, «5XXXXXXXX» ([validatePhone]'s
  /// rule 3); behind any other code the neutral [kOtherPhoneHint], because their plans are not ours to encode
  /// and the Saudi shape would tell a +39 caller to type a number that starts with 5 (pathwalk F-sweep F08).
  String get phoneHint => dialCode == '+966' ? kSaudiPhoneHint : kOtherPhoneHint;

  /// The account phone for a subscriber number as users actually type it.
  ///
  /// Users overwhelmingly write their number in the national form —
  /// `05XXXXXXXX` — and blind concatenation produced `+96605XXXXXXXX`: an
  /// impossible number the WhatsApp OTP can never reach, and a lookup key
  /// that misses the account stored as `+9665XXXXXXXX`, steering a returning
  /// user into "no account on this number" and a duplicate sign-up. So the
  /// trunk `0` is stripped, and so is a re-typed dial code (`96650...`
  /// pasted whole into the field) when what remains is still long enough to
  /// be a subscriber number.
  String composePhone(String subscriber) {
    String digits = subscriber.trim().replaceAll(RegExp(r'[\s\-]'), '');
    if (digits.startsWith('+')) digits = digits.substring(1);
    if (digits.startsWith(dialDigits) &&
        digits.length >= dialDigits.length + 6) {
      digits = digits.substring(dialDigits.length);
    }
    while (digits.startsWith('0')) {
      digits = digits.substring(1);
    }
    return '$dialCode$digits';
  }

  @override
  String toString() => '$flag $nameAr ($dialCode)';
}

/// The Saudi mobile's shape: 5 and eight more digits, as the field's hint ([Country.phoneHint]).
const String kSaudiPhoneHint = '5XXXXXXXX';

/// Every other country's hint: digits, no first digit and no length promised ([Country.phoneHint]).
const String kOtherPhoneHint = 'XXXXXXXXXX';

/// The phone check of every screen that asks for one (sign-in, both sign-ups), the site's
/// `validatePhone` with its country (webapp/src/lib/phone.ts), word for word:
///   1. digits only, six to fifteen of them as typed;
///   2. the number it will actually compose ([Country.composePhone]) is eight to fifteen digits —
///      the session refuses anything else, after the code was already spent;
///   3. behind +966 it is a Saudi mobile: 5 and eight more digits. The app used to stop at the
///      length, so a Saudi number the gateway cannot route went on to a code that never came
///      (main2's parity sweep, rule 5). Only +966: other countries' plans are not ours to encode.
String? validatePhone(String raw, Country country) {
  final String value = raw.trim();
  if (value.isEmpty) return 'برجاء إدخال رقم الجوال';
  if (!RegExp(r'^[0-9]+$').hasMatch(value)) return 'برجاء إدخال أرقام فقط';
  if (value.length < 6 || value.length > 15) return 'رقم الجوال غير صحيح';
  final String digits = country.composePhone(value).replaceAll(RegExp(r'\D'), '');
  if (digits.length < 8 || digits.length > 15) return 'رقم الجوال غير صحيح';
  if (country.dialCode == '+966' && !RegExp(r'^9665\d{8}$').hasMatch(digits)) {
    return 'رقم الجوال السعودي يبدأ بـ 5 ويتكون من 9 أرقام';
  }
  return null;
}

abstract class Countries {
  /// Default when nothing has been chosen yet.
  static const Country saudiArabia = Country('SA', '+966', 'السعودية', '🇸🇦');

  /// Shown at the top of the picker.
  static const List<String> preferredIso = <String>[
    'SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'YE',
    'EG', 'JO', 'SY', 'LB', 'IQ', 'PS',
    'SD', 'LY', 'TN', 'DZ', 'MA', 'MR', 'SO', 'DJ', 'KM',
    'PK', 'IN', 'BD', 'PH', 'ID', 'NP', 'LK',
  ];

  static List<Country> get preferred => preferredIso
      .map((iso) => byIso(iso))
      .whereType<Country>()
      .toList(growable: false);

  static Country? byIso(String iso) {
    for (final Country c in all) {
      if (c.iso == iso) return c;
    }
    return null;
  }

  /// Longest-prefix match, so `+9715...` resolves to the UAE rather than to a
  /// shorter code that happens to be a prefix of it.
  static Country? byDialCode(String dialCode) {
    final String needle =
        dialCode.startsWith('+') ? dialCode : '+$dialCode';
    Country? best;
    for (final Country c in all) {
      if (needle.startsWith(c.dialCode)) {
        if (best == null || c.dialCode.length > best.dialCode.length) best = c;
      }
    }
    return best;
  }

  /// Matches on Arabic name, ISO code or dial code. The dial code is typed on
  /// an Arabic-numeral keyboard too, so Arabic-Indic and Persian digits are
  /// read as 0-9 first («٩٧١» finds the UAE).
  static List<Country> search(String query) {
    final String q = toLatinDigits(query).trim().toLowerCase();
    if (q.isEmpty) return all;
    final String digits = q.replaceAll(RegExp(r'[^0-9]'), '');
    return all.where((c) {
      if (c.nameAr.contains(q)) return true;
      if (c.iso.toLowerCase().contains(q)) return true;
      if (digits.isNotEmpty && c.dialDigits.contains(digits)) return true;
      return false;
    }).toList(growable: false);
  }

  static const List<Country> all = <Country>[
    Country('SA', '+966', 'السعودية', '🇸🇦'),
    Country('AE', '+971', 'الإمارات', '🇦🇪'),
    Country('KW', '+965', 'الكويت', '🇰🇼'),
    Country('QA', '+974', 'قطر', '🇶🇦'),
    Country('BH', '+973', 'البحرين', '🇧🇭'),
    Country('OM', '+968', 'عُمان', '🇴🇲'),
    Country('YE', '+967', 'اليمن', '🇾🇪'),
    Country('EG', '+20', 'مصر', '🇪🇬'),
    Country('JO', '+962', 'الأردن', '🇯🇴'),
    Country('SY', '+963', 'سوريا', '🇸🇾'),
    Country('LB', '+961', 'لبنان', '🇱🇧'),
    Country('IQ', '+964', 'العراق', '🇮🇶'),
    Country('PS', '+970', 'فلسطين', '🇵🇸'),
    Country('SD', '+249', 'السودان', '🇸🇩'),
    Country('LY', '+218', 'ليبيا', '🇱🇾'),
    Country('TN', '+216', 'تونس', '🇹🇳'),
    Country('DZ', '+213', 'الجزائر', '🇩🇿'),
    Country('MA', '+212', 'المغرب', '🇲🇦'),
    Country('MR', '+222', 'موريتانيا', '🇲🇷'),
    Country('SO', '+252', 'الصومال', '🇸🇴'),
    Country('DJ', '+253', 'جيبوتي', '🇩🇯'),
    Country('KM', '+269', 'جزر القمر', '🇰🇲'),
    Country('TR', '+90', 'تركيا', '🇹🇷'),
    Country('IR', '+98', 'إيران', '🇮🇷'),
    Country('PK', '+92', 'باكستان', '🇵🇰'),
    Country('IN', '+91', 'الهند', '🇮🇳'),
    Country('BD', '+880', 'بنغلاديش', '🇧🇩'),
    Country('LK', '+94', 'سريلانكا', '🇱🇰'),
    Country('NP', '+977', 'نيبال', '🇳🇵'),
    Country('PH', '+63', 'الفلبين', '🇵🇭'),
    Country('ID', '+62', 'إندونيسيا', '🇮🇩'),
    Country('MY', '+60', 'ماليزيا', '🇲🇾'),
    Country('SG', '+65', 'سنغافورة', '🇸🇬'),
    Country('TH', '+66', 'تايلاند', '🇹🇭'),
    Country('VN', '+84', 'فيتنام', '🇻🇳'),
    Country('CN', '+86', 'الصين', '🇨🇳'),
    Country('JP', '+81', 'اليابان', '🇯🇵'),
    Country('KR', '+82', 'كوريا الجنوبية', '🇰🇷'),
    Country('AF', '+93', 'أفغانستان', '🇦🇫'),
    Country('AZ', '+994', 'أذربيجان', '🇦🇿'),
    Country('KZ', '+7', 'كازاخستان', '🇰🇿'),
    Country('UZ', '+998', 'أوزبكستان', '🇺🇿'),
    Country('TM', '+993', 'تركمانستان', '🇹🇲'),
    Country('KG', '+996', 'قيرغيزستان', '🇰🇬'),
    Country('TJ', '+992', 'طاجيكستان', '🇹🇯'),
    Country('GB', '+44', 'المملكة المتحدة', '🇬🇧'),
    Country('IE', '+353', 'أيرلندا', '🇮🇪'),
    Country('FR', '+33', 'فرنسا', '🇫🇷'),
    Country('DE', '+49', 'ألمانيا', '🇩🇪'),
    Country('IT', '+39', 'إيطاليا', '🇮🇹'),
    Country('ES', '+34', 'إسبانيا', '🇪🇸'),
    Country('PT', '+351', 'البرتغال', '🇵🇹'),
    Country('NL', '+31', 'هولندا', '🇳🇱'),
    Country('BE', '+32', 'بلجيكا', '🇧🇪'),
    Country('CH', '+41', 'سويسرا', '🇨🇭'),
    Country('AT', '+43', 'النمسا', '🇦🇹'),
    Country('SE', '+46', 'السويد', '🇸🇪'),
    Country('NO', '+47', 'النرويج', '🇳🇴'),
    Country('DK', '+45', 'الدنمارك', '🇩🇰'),
    Country('FI', '+358', 'فنلندا', '🇫🇮'),
    Country('PL', '+48', 'بولندا', '🇵🇱'),
    Country('CZ', '+420', 'التشيك', '🇨🇿'),
    Country('GR', '+30', 'اليونان', '🇬🇷'),
    Country('RO', '+40', 'رومانيا', '🇷🇴'),
    Country('UA', '+380', 'أوكرانيا', '🇺🇦'),
    Country('RU', '+7', 'روسيا', '🇷🇺'),
    Country('US', '+1', 'الولايات المتحدة', '🇺🇸'),
    Country('CA', '+1', 'كندا', '🇨🇦'),
    Country('MX', '+52', 'المكسيك', '🇲🇽'),
    Country('BR', '+55', 'البرازيل', '🇧🇷'),
    Country('AR', '+54', 'الأرجنتين', '🇦🇷'),
    Country('CL', '+56', 'تشيلي', '🇨🇱'),
    Country('CO', '+57', 'كولومبيا', '🇨🇴'),
    Country('PE', '+51', 'بيرو', '🇵🇪'),
    Country('AU', '+61', 'أستراليا', '🇦🇺'),
    Country('NZ', '+64', 'نيوزيلندا', '🇳🇿'),
    Country('ZA', '+27', 'جنوب أفريقيا', '🇿🇦'),
    Country('NG', '+234', 'نيجيريا', '🇳🇬'),
    Country('KE', '+254', 'كينيا', '🇰🇪'),
    Country('ET', '+251', 'إثيوبيا', '🇪🇹'),
    Country('GH', '+233', 'غانا', '🇬🇭'),
    Country('TZ', '+255', 'تنزانيا', '🇹🇿'),
    Country('UG', '+256', 'أوغندا', '🇺🇬'),
    Country('SN', '+221', 'السنغال', '🇸🇳'),
    Country('CI', '+225', 'ساحل العاج', '🇨🇮'),
    Country('CM', '+237', 'الكاميرون', '🇨🇲'),
    Country('ML', '+223', 'مالي', '🇲🇱'),
    Country('NE', '+227', 'النيجر', '🇳🇪'),
    Country('TD', '+235', 'تشاد', '🇹🇩'),
    Country('ER', '+291', 'إريتريا', '🇪🇷'),
  ];
}
