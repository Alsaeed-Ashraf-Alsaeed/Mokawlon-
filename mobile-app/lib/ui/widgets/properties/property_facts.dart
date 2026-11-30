// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/// What an advert's page says about the property, in words: the rows of its «المواصفات» card.
///
/// THE OWNER'S RULE (23 Nov 2026, pathwalk items 18 and 20): «anything the user adds to the property has to be displayed — things
/// that have to be seen by the customers». The page used to draw the type's answered questions and nothing else, so the area the
/// publisher typed at the top of «المواصفات» (stored in the advert's own `area`, not in `specs`) was never in the card; a new
/// unit's «عمر العقار» read «0 سنة»; the ground floor read «الدور: 0»; a yearly income read «1500000 ريال». Every one of those is
/// said here, once, for the viewer and for the owner alike, from the same catalogue the form asks its questions from
/// ([askedFields]) so a question added to a type is on its page the day it is asked.
///
/// Pure: no widget, no cubit. The page draws these rows, and `test/property_page_fields_test.dart` walks every type under every
/// offer it takes and holds that each question the form asks is in them, in words.
library;

import '../../../data/models/property_model.dart';
import '../../../data/properties/property_schema.dart';
import '../notifications/arabic_relative_time.dart' show arabicCounted;

/// One line of «المواصفات»: [key] names it (`area`, or the question's own key), [label] is the question as the form asked it,
/// [value] is the answer in words.
class PropertyFact {
  const PropertyFact(this.key, this.label, this.value);

  final String key;
  final String label;
  final String value;

  @override
  String toString() => '$label: $value';
}

/// [n] grouped in thousands, western digits, as the price is (`4722` → `4,722`, `1500000.5` → `1,500,000.5`). The same
/// convention as [propertyPriceLabel]: Arabic-Indic grouping rendered inconsistently across devices.
String groupThousands(num n) {
  final bool negative = n < 0;
  final String text = (negative ? -n : n).toString();
  final int dot = text.indexOf('.');
  final String whole = dot < 0 ? text : text.substring(0, dot);
  final String fraction = dot < 0 ? '' : text.substring(dot);
  final String grouped = whole.replaceAllMapped(RegExp(r'(\d)(?=(\d{3})+$)'), (Match m) => '${m[1]},');
  return '${negative ? '-' : ''}$grouped${fraction == '.0' ? '' : fraction}';
}

/// A number as the page says it: whole numbers without a decimal point, grouped in thousands.
String _number(num value) => groupThousands(value == value.roundToDouble() ? value.toInt() : value);

const List<String> _yearForms = <String>['سنة واحدة', 'سنتان', 'سنوات', 'سنة'];
const List<String> _monthForms = <String>['شهر واحد', 'شهران', 'أشهر', 'شهرًا'];

/// «جديد» for a property whose age is 0, as the form's hint says to write it («اكتب 0 إن كان جديدًا»), and the years counted the
/// Arabic way otherwise («سنة واحدة»، «سنتان»، «5 سنوات»، «12 سنة»). «عمر العقار 0 سنة» was the walk's finding (F28, item 21).
String ageWords(num years) => years <= 0 ? 'جديد' : arabicCounted(years.round(), _yearForms);

/// What the answer to one question reads as on the page, or null when it is not drawn: a «لا», an empty text, an empty list.
///
/// A «لا» is not drawn on purpose, as it always was: every yes/no question is a feature the property has, and its absence
/// says it. [field] gives the unit and the kind; a few keys have a word of their own where the number alone misleads (the
/// form tells the publisher to write 0 for the ground floor and for a new property). [used] is that the publisher called the
/// property «مستعمل»: a used property of age 0 is «أقل من سنة», never «جديد» beside «مستعمل». A minimum term of 0 months is no
/// term, so it is not drawn («0 شهر» says nothing a customer can use).
String? specValueWords(SpecField field, Object? value, {bool used = false}) {
  if (value == null) return null;
  if (value is bool) return value ? 'نعم' : null;
  if (value is List) {
    final String joined = value.whereType<String>().map((String s) => s.trim()).where((String s) => s.isNotEmpty).join('، ');
    return joined.isEmpty ? null : joined;
  }
  if (value is num) {
    if (!value.isFinite) return null;
    if (field.key == 'ageYears') return value <= 0 && used ? 'أقل من سنة' : ageWords(value);
    if (field.key == 'floorNumber' && value == 0) return 'الأرضي';
    if (field.unit == 'شهر') return value <= 0 ? null : arabicCounted(value.round(), _monthForms);
    return field.unit == null ? _number(value) : '${_number(value)} ${field.unit}';
  }
  final String text = '$value'.trim();
  return text.isEmpty ? null : text;
}

/// The area question this advert was asked: the type's own words, or «المساحة المطلوبة تقريبًا» for a «مطلوب» ad
/// ([kWantedArea]); null for a type that asks none (a bed, a parking bay, an advertising board), whose area an older advert may
/// still hold, unseen. A type this build does not know is asked the plain «المساحة».
AreaQuestion? areaQuestionOf(Property property) {
  final PropertyTypeSpec? spec = property.typeSpec;
  if (spec == null) return const AreaQuestion('المساحة', '');
  if (spec.area == null) return null;
  return property.offerGroup == PropertyOfferGroup.wanted ? kWantedArea : spec.area;
}

/// The rows of «المواصفات»: the area first, as the form asks it first, then each question the type is asked under this offer
/// that the publisher answered, in the catalogue's order — so two adverts of one type always read in one order.
///
/// An answer the advert still holds from an offer it no longer has, or under a «نعم» since turned «لا», is not drawn
/// ([askedFields]). A licence's number is no viewer's (owner, 13 Nov 2026): its badge stands in the licence strip, unless
/// [licenceNumbers] — a moderator, who checks them, reads them in the table as before. Since pwR5-PQ the public detail takes the
/// numbers out of the specs for every reader, so only a row that carries them has any to draw: the moderators' queue row, which the
/// review page keeps through its re-read ([Property.keepModeratorFields]).
List<PropertyFact> propertyFacts(Property property, {bool licenceNumbers = false}) {
  final List<PropertyFact> rows = <PropertyFact>[];
  final AreaQuestion? area = areaQuestionOf(property);
  if (area != null && property.area > 0) {
    rows.add(PropertyFact('area', area.label, '${_number(property.area)} م²'));
  }
  final PropertyTypeSpec? spec = property.typeSpec;
  if (spec != null) rows.addAll(_specFacts(property, spec, licenceNumbers));
  // The SPL short address, where an older advert holds one: the form asks none today, but what a publisher gave is shown.
  final String address = property.nationalAddress.trim();
  if (address.isNotEmpty) rows.add(PropertyFact('nationalAddress', 'العنوان الوطني', address));
  return rows;
}

Iterable<PropertyFact> _specFacts(Property property, PropertyTypeSpec spec, bool licenceNumbers) sync* {
  for (final SpecField field in askedFields(spec, property.offerType, property.specs)) {
    final Object? value = property.specs[field.key];
    if (!licenceNumbers && kLicenceSpecBadges.containsKey(field.key) && licenceNumberGiven(value)) continue;
    final String? words = specValueWords(field, value, used: property.specs['condition'] == 'مستعمل');
    if (words != null) yield PropertyFact(field.key, field.label, words);
  }
}

/// «4,722 ريال/م²» for a sale and «4,722 ريال/م² سنويًا» for a yearly rent — the asking price by the metre, or null when the advert
/// has none to give ([Property.pricePerMeter]).
///
/// Only where the price is a whole price for the whole property over a stated area: a sale, an off-plan sale, an auction (its
/// opening price), a yearly rent and an investment (a rent by the year; owner, 23 Nov 2026). Not a daily or a monthly rent (a
/// price per night or per month over an area is no figure a customer compares), not a تقبيل (the price is the key money alone),
/// not a partnership, and not a «مطلوب» ad: a seeker's budget is not an asking price, and «per metre» of it would be a figure
/// nobody stated.
String? pricePerMeterWords(Property property) {
  final String? perYear = switch (property.offerType) {
    PropertyOfferType.sale || PropertyOfferType.offPlanSale || PropertyOfferType.auction => '',
    PropertyOfferType.yearlyRent || PropertyOfferType.investment => ' سنويًا',
    _ => null,
  };
  if (perYear == null) return null;
  final num? perMeter = property.pricePerMeter;
  return perMeter == null ? null : '${groupThousands(perMeter.round())} ريال/م²$perYear';
}

/// «مشاهدة واحدة»، «مشاهدتان»، «3 مشاهدات»، «11 مشاهدة»، «1,200 مشاهدة» — the page's count of openings, counted the Arabic way
/// (the last two digits decide, as they do when the number is read out) and grouped in thousands. Zero is «0 مشاهدة».
String viewsWords(int count) {
  if (count == 1) return 'مشاهدة واحدة';
  if (count == 2) return 'مشاهدتان';
  final int tail = count % 100;
  final String n = groupThousands(count);
  return tail >= 3 && tail <= 10 ? '$n مشاهدات' : '$n مشاهدة';
}
