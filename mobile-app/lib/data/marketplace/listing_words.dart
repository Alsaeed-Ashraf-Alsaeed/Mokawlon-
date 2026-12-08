// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../arabic_count.dart' show arabicCount;
import '../models/listing_model.dart' show ListingDealStatus, ListingPriceUnit;
import '../properties/board_filters.dart' show groupDigits;
import 'listing_schema.dart' show ListingOfferType;

// Every word a good's card, page, list, chat card and queue say about HOW it is offered, in one file: the goods plan's §4 (PLAN.md, GO from the
// owner on 25 Nov 2026), word for word. A screen never writes «طن» or «محجوز» or «المشتري» itself; it asks here, by mode, so the same ad reads
// the same on every surface and a test can hold the whole table to the plan.
//
// THE KEY STAYS THE STORED VALUE, THE WORDS ARE DISPLAY ONLY. A unit the table does not know (an old row's «ساعة», a newer build's) reads as its
// own key, never as nothing; nothing here rewrites what a listing stores. The form that WRITES the new shapes is a later batch; this file is
// what lets the app read them, and the old keys, correctly before then.

// ------------------------------------------------------------------ modes

/// The four ways a good is offered (goods plan §2.1). The stored offer has nine old keys and the tenth, `rent`; a reader folds them onto these.
enum ListingMode {
  /// «للبيع»: what the seller owns, priced per the unit it is counted in.
  sale,

  /// «للإيجار»: priced by a period of time and by nothing else.
  rent,

  /// «مطلوب للشراء»: a quantity wanted, with an optional budget per unit.
  wantedBuy,

  /// «مطلوب للإيجار»: a period wanted, with an optional budget per period.
  wantedRent,
}

/// The mode a stored offer reads as (goods plan §2.3): `clearance` and `exchange` are a sale; `dailyRent`, `weeklyRent`, `monthlyRent` and
/// `withOperator` are a rent, whose period is the one the listing stores (or, where it stores none, the one its old key is named for).
ListingMode listingModeOf(ListingOfferType offer) {
  switch (offer) {
    case ListingOfferType.sale:
    case ListingOfferType.clearance:
    case ListingOfferType.exchange:
      return ListingMode.sale;
    case ListingOfferType.dailyRent:
    case ListingOfferType.weeklyRent:
    case ListingOfferType.monthlyRent:
    case ListingOfferType.withOperator:
    case ListingOfferType.rent:
      return ListingMode.rent;
    case ListingOfferType.wantedBuy:
      return ListingMode.wantedBuy;
    case ListingOfferType.wantedRent:
      return ListingMode.wantedRent;
  }
}

extension ListingModeInfo on ListingMode {
  /// A «مطلوب» post: it states a budget, never a price.
  bool get isWanted => this == ListingMode.wantedBuy || this == ListingMode.wantedRent;

  /// Priced by a period of time (a rent, or a wish to rent), not per a unit of what is sold.
  bool get isTimed => this == ListingMode.rent || this == ListingMode.wantedRent;

  /// The chip on the card and the page (goods plan §6).
  String get label {
    switch (this) {
      case ListingMode.sale:
        return 'للبيع';
      case ListingMode.rent:
        return 'للإيجار';
      case ListingMode.wantedBuy:
        return 'مطلوب للشراء';
      case ListingMode.wantedRent:
        return 'مطلوب للإيجار';
    }
  }
}

// ------------------------------------------------------------------ units

/// One row of §4.1: a unit a good is counted in, in every form a screen draws it.
class ListingUnitWords {
  const ListingUnitWords({required this.chip, required this.pill, required this.each, required this.plural, required this.decimals});

  /// The choice in the form: «بالطن».
  final String chip;

  /// Beside a number: «200 طن», «900 ريال / طن».
  final String pill;

  /// «سعر … الواحد»: «الطن الواحد».
  final String each;

  /// «الأطنان».
  final String plural;

  /// How many decimals a quantity of it may carry: 3 for a measured unit, 0 for a counted one.
  final int decimals;
}

/// §4.1, by the stored key. Every unit any type offers is a row here, except the two time words an old row still carries as a sale unit («ساعة»,
/// «يوم»: kept on old rows, never offered again), which read as themselves. A test holds the catalogue to this table.
const Map<String, ListingUnitWords> kListingUnitWords = <String, ListingUnitWords>{
  'قطعة': ListingUnitWords(chip: 'بالقطعة', pill: 'قطعة', each: 'القطعة الواحدة', plural: 'القطع', decimals: 0),
  'كيس': ListingUnitWords(chip: 'بالكيس', pill: 'كيس', each: 'الكيس الواحد', plural: 'الأكياس', decimals: 0),
  'طن': ListingUnitWords(chip: 'بالطن', pill: 'طن', each: 'الطن الواحد', plural: 'الأطنان', decimals: 3),
  'كيلوجرام': ListingUnitWords(chip: 'بالكيلوجرام', pill: 'كيلوجرام', each: 'الكيلوجرام الواحد', plural: 'الكيلوجرامات', decimals: 3),
  'متر مكعب': ListingUnitWords(chip: 'بالمتر المكعب', pill: 'متر مكعب', each: 'المتر المكعب الواحد', plural: 'الأمتار المكعبة', decimals: 3),
  'متر مربع': ListingUnitWords(chip: 'بالمتر المربع', pill: 'متر مربع', each: 'المتر المربع الواحد', plural: 'الأمتار المربعة', decimals: 3),
  'متر طولي': ListingUnitWords(chip: 'بالمتر الطولي', pill: 'متر طولي', each: 'المتر الطولي الواحد', plural: 'الأمتار الطولية', decimals: 3),
  'لوح': ListingUnitWords(chip: 'باللوح', pill: 'لوح', each: 'اللوح الواحد', plural: 'الألواح', decimals: 0),
  'لفة': ListingUnitWords(chip: 'باللفة', pill: 'لفة', each: 'اللفة الواحدة', plural: 'اللفات', decimals: 0),
  'لتر': ListingUnitWords(chip: 'باللتر', pill: 'لتر', each: 'اللتر الواحد', plural: 'اللترات', decimals: 3),
  'ملليلتر': ListingUnitWords(chip: 'بالملليلتر', pill: 'ملليلتر', each: 'الملليلتر الواحد', plural: 'الملليلترات', decimals: 0),
  'جالون': ListingUnitWords(chip: 'بالجالون', pill: 'جالون', each: 'الجالون الواحد', plural: 'الجالونات', decimals: 3),
  'برميل': ListingUnitWords(chip: 'بالبرميل', pill: 'برميل', each: 'البرميل الواحد', plural: 'البراميل', decimals: 0),
  'علبة': ListingUnitWords(chip: 'بالعلبة', pill: 'علبة', each: 'العلبة الواحدة', plural: 'العلب', decimals: 0),
  'كرتون': ListingUnitWords(chip: 'بالكرتون', pill: 'كرتون', each: 'الكرتون الواحد', plural: 'الكراتين', decimals: 0),
  'طقم': ListingUnitWords(chip: 'بالطقم', pill: 'طقم', each: 'الطقم الواحد', plural: 'الأطقم', decimals: 0),
  'طبلية': ListingUnitWords(chip: 'بالطبلية', pill: 'طبلية', each: 'الطبلية الواحدة', plural: 'الطبالي', decimals: 0),
  'وجبة نقل': ListingUnitWords(chip: 'بالنقلة', pill: 'نقلة', each: 'النقلة الواحدة', plural: 'النقلات', decimals: 0),
  'وحدة': ListingUnitWords(chip: 'بالوحدة', pill: 'وحدة', each: 'الوحدة الواحدة', plural: 'الوحدات', decimals: 0),
};

/// «بالطن». A key the table does not know is its own word, never nothing.
String listingUnitChip(String key) => kListingUnitWords[key.trim()]?.chip ?? key.trim();

/// «طن»: what stands beside a number. Unknown: the key itself.
String listingUnitPill(String key) => kListingUnitWords[key.trim()]?.pill ?? key.trim();

/// «الطن الواحد». Unknown: the key itself.
String listingUnitEach(String key) => kListingUnitWords[key.trim()]?.each ?? key.trim();

/// «الأطنان». Unknown: the key itself.
String listingUnitPlural(String key) => kListingUnitWords[key.trim()]?.plural ?? key.trim();

/// How many decimals a quantity in [key] may carry (3, or 0 for a counted unit and for a unit this build does not know).
int listingUnitDecimals(String key) => kListingUnitWords[key.trim()]?.decimals ?? 0;

// ------------------------------------------------------------ count words

/// The case a counted noun stands in (goods partial-take plan §4). Only a count of one and a count of two change with it: «طن واحد» / «طنًا واحدًا»,
/// «طنان» / «طنين». Three and up take the plural or the accusative singular in every case. A subject, a predicate and a label («متوفر 8 أمتار طولية»,
/// «الكمية: طنان») are [nom]; the object of a verb («أخذت طنًا واحدًا») is [acc]; after a preposition or a noun («بـ طنين», «ثمن طنين») is [gen].
enum ArCase { nom, acc, gen }

/// One unit's count words (plan §4), by its stored key: every form [listingCount] draws. All are the words as written, never derived from another.
class ListingCountWords {
  const ListingCountWords({
    required this.single,
    required this.one,
    required this.oneAcc,
    required this.twoObl,
    required this.twoNom,
    required this.plural,
    required this.acc,
  });

  /// The bare singular, = the pill («نقلة» for «وجبة نقل»): after a fraction, a hundred and a thousand («2.5 طن», «200 متر مربع»).
  final String single;

  /// A count of one, nominative and genitive, with no digit: «طن واحد», «قطعة واحدة».
  final String one;

  /// A count of one, accusative: every word takes its tanween, then «واحدًا» («مترًا مربعًا واحدًا»); a word in ة keeps its spelling («قطعة واحدة»).
  final String oneAcc;

  /// A count of two, accusative and genitive: «طنين».
  final String twoObl;

  /// A count of two, nominative: «طنان».
  final String twoNom;

  /// Three to ten, and a hundred and three to ten: «أطنان».
  final String plural;

  /// Eleven to ninety-nine, and a hundred and eleven to ninety-nine: «طنًا».
  final String acc;
}

/// The 19 units of [kListingUnitWords] and the two time words an old sale carries («ساعة», «يوم»), written out from the plan's §4 table. A test
/// holds every row to it, and holds [ListingCountWords.single] to the unit's pill.
const Map<String, ListingCountWords> kListingCountWords = <String, ListingCountWords>{
  'قطعة': ListingCountWords(single: 'قطعة', one: 'قطعة واحدة', oneAcc: 'قطعة واحدة', twoObl: 'قطعتين', twoNom: 'قطعتان', plural: 'قطع', acc: 'قطعة'),
  'كيس': ListingCountWords(single: 'كيس', one: 'كيس واحد', oneAcc: 'كيسًا واحدًا', twoObl: 'كيسين', twoNom: 'كيسان', plural: 'أكياس', acc: 'كيسًا'),
  'طن': ListingCountWords(single: 'طن', one: 'طن واحد', oneAcc: 'طنًا واحدًا', twoObl: 'طنين', twoNom: 'طنان', plural: 'أطنان', acc: 'طنًا'),
  'كيلوجرام': ListingCountWords(single: 'كيلوجرام', one: 'كيلوجرام واحد', oneAcc: 'كيلوجرامًا واحدًا', twoObl: 'كيلوجرامين', twoNom: 'كيلوجرامان', plural: 'كيلوجرامات', acc: 'كيلوجرامًا'),
  'متر مكعب': ListingCountWords(single: 'متر مكعب', one: 'متر مكعب واحد', oneAcc: 'مترًا مكعبًا واحدًا', twoObl: 'مترين مكعبين', twoNom: 'متران مكعبان', plural: 'أمتار مكعبة', acc: 'مترًا مكعبًا'),
  'متر مربع': ListingCountWords(single: 'متر مربع', one: 'متر مربع واحد', oneAcc: 'مترًا مربعًا واحدًا', twoObl: 'مترين مربعين', twoNom: 'متران مربعان', plural: 'أمتار مربعة', acc: 'مترًا مربعًا'),
  'متر طولي': ListingCountWords(single: 'متر طولي', one: 'متر طولي واحد', oneAcc: 'مترًا طوليًا واحدًا', twoObl: 'مترين طوليين', twoNom: 'متران طوليان', plural: 'أمتار طولية', acc: 'مترًا طوليًا'),
  'لوح': ListingCountWords(single: 'لوح', one: 'لوح واحد', oneAcc: 'لوحًا واحدًا', twoObl: 'لوحين', twoNom: 'لوحان', plural: 'ألواح', acc: 'لوحًا'),
  'لفة': ListingCountWords(single: 'لفة', one: 'لفة واحدة', oneAcc: 'لفة واحدة', twoObl: 'لفتين', twoNom: 'لفتان', plural: 'لفات', acc: 'لفة'),
  'لتر': ListingCountWords(single: 'لتر', one: 'لتر واحد', oneAcc: 'لترًا واحدًا', twoObl: 'لترين', twoNom: 'لتران', plural: 'لترات', acc: 'لترًا'),
  'ملليلتر': ListingCountWords(single: 'ملليلتر', one: 'ملليلتر واحد', oneAcc: 'ملليلترًا واحدًا', twoObl: 'ملليلترين', twoNom: 'ملليلتران', plural: 'ملليلترات', acc: 'ملليلترًا'),
  'جالون': ListingCountWords(single: 'جالون', one: 'جالون واحد', oneAcc: 'جالونًا واحدًا', twoObl: 'جالونين', twoNom: 'جالونان', plural: 'جالونات', acc: 'جالونًا'),
  'برميل': ListingCountWords(single: 'برميل', one: 'برميل واحد', oneAcc: 'برميلًا واحدًا', twoObl: 'برميلين', twoNom: 'برميلان', plural: 'براميل', acc: 'برميلًا'),
  'علبة': ListingCountWords(single: 'علبة', one: 'علبة واحدة', oneAcc: 'علبة واحدة', twoObl: 'علبتين', twoNom: 'علبتان', plural: 'علب', acc: 'علبة'),
  'كرتون': ListingCountWords(single: 'كرتون', one: 'كرتون واحد', oneAcc: 'كرتونًا واحدًا', twoObl: 'كرتونين', twoNom: 'كرتونان', plural: 'كراتين', acc: 'كرتونًا'),
  'طقم': ListingCountWords(single: 'طقم', one: 'طقم واحد', oneAcc: 'طقمًا واحدًا', twoObl: 'طقمين', twoNom: 'طقمان', plural: 'أطقم', acc: 'طقمًا'),
  'طبلية': ListingCountWords(single: 'طبلية', one: 'طبلية واحدة', oneAcc: 'طبلية واحدة', twoObl: 'طبليتين', twoNom: 'طبليتان', plural: 'طبالي', acc: 'طبلية'),
  'وجبة نقل': ListingCountWords(single: 'نقلة', one: 'نقلة واحدة', oneAcc: 'نقلة واحدة', twoObl: 'نقلتين', twoNom: 'نقلتان', plural: 'نقلات', acc: 'نقلة'),
  'وحدة': ListingCountWords(single: 'وحدة', one: 'وحدة واحدة', oneAcc: 'وحدة واحدة', twoObl: 'وحدتين', twoNom: 'وحدتان', plural: 'وحدات', acc: 'وحدة'),
  'ساعة': ListingCountWords(single: 'ساعة', one: 'ساعة واحدة', oneAcc: 'ساعة واحدة', twoObl: 'ساعتين', twoNom: 'ساعتان', plural: 'ساعات', acc: 'ساعة'),
  'يوم': ListingCountWords(single: 'يوم', one: 'يوم واحد', oneAcc: 'يومًا واحدًا', twoObl: 'يومين', twoNom: 'يومان', plural: 'أيام', acc: 'يومًا'),
};

/// A quantity with its unit, in the agreement Arabic gives a number (plan §4):
///
///  * a fraction: the digits and the bare singular («2.5 طن»);
///  * one: the unit and «واحد» / «واحدة», no digit («طن واحد»; accusative «طنًا واحدًا»);
///  * two: the dual, no digit, by [grammaticalCase] («طنان» nominative, «طنين» otherwise);
///  * three to ten, by the last two digits: the digits and the plural («3 أطنان», «104 أكياس»);
///  * eleven to ninety-nine, by the last two digits: the digits and the accusative singular («15 طنًا», «120 مترًا مربعًا»);
///  * anything else (zero, a hundred, 101, 200, 1000): the digits and the bare singular («200 متر مربع»).
///
/// The digits are western, grouped in thousands as the money is («1,000 طن»), with the decimals they have. THE UNIT IS [unitKey], a stored key of
/// [kListingCountWords]. A key the table does not know, or none, reads from [unitRaw] when it holds the seller's own words, else as the key itself,
/// after the digits as written and never agreed with the count; with neither, the digits alone. [unitRaw] never overrides a known key.
///
/// The thresholds are [arabicCount]'s (one engine for «5 مشاريع» and «5 أطنان»); the fraction and the grouping are what it cannot carry, since it
/// counts whole numbers and writes them ungrouped.
///
/// [grammaticalCase] has no default: every sentence names the case it needs (a subject, a predicate and a label are [ArCase.nom]; the object of a verb
/// is [ArCase.acc]; after a preposition or a noun [ArCase.gen]), so a new caller decides it instead of inheriting one (plan §10).
String listingCount(num n, String? unitKey, String? unitRaw, {required ArCase grammaticalCase}) {
  final String shown = listingNumber(n);
  final int dot = shown.indexOf('.');
  final String whole = dot < 0 ? shown : shown.substring(0, dot);
  final String digits = '${groupDigits(int.parse(whole))}${dot < 0 ? '' : shown.substring(dot)}';
  final String key = (unitKey ?? '').trim();
  final ListingCountWords? words = kListingCountWords[key];
  if (words == null) {
    final String own = (unitRaw ?? '').trim();
    final String text = own.isNotEmpty ? own : key;
    return text.isEmpty ? digits : '$digits $text';
  }
  if (dot >= 0) return '$digits ${words.single}';
  final int count = int.parse(whole);
  final String said = arabicCount(
    count,
    one: grammaticalCase == ArCase.acc ? words.oneAcc : words.one,
    two: grammaticalCase == ArCase.nom ? words.twoNom : words.twoObl,
    few: words.plural,
    many: words.acc,
    single: words.single,
  );
  // arabicCount writes the digits bare; a thousand and up are grouped here, and «واحد» / the dual carry no digits to group.
  return said.startsWith('$count ') ? '$digits${said.substring('$count'.length)}' : said;
}

// ---------------------------------------------------------------- numbers

/// A quantity as a person writes it: whole numbers whole, and the decimals it has («2.5», «0.125») with no trailing zeros, never «2.0».
/// Three decimals at most, which is as many as a measured unit takes.
String listingNumber(num value) => _trimmed(value.toStringAsFixed(3));

/// An amount of riyals as the property price is written: grouped in thousands, western digits («2,990»), and the halalas it has («3.75»),
/// never a trailing «.00». (Pathwalk item 29 grouped the whole riyals; a price that has halalas is no longer cut to them.)
String listingMoney(num value) {
  final List<String> parts = value.toStringAsFixed(2).split('.');
  final String whole = groupDigits(int.parse(parts[0]));
  final String halalas = parts[1].replaceFirst(RegExp(r'0+$'), '');
  return halalas.isEmpty ? whole : '$whole.$halalas';
}

String _trimmed(String fixed) {
  if (!fixed.contains('.')) return fixed;
  final String t = fixed.replaceFirst(RegExp(r'0+$'), '');
  return t.endsWith('.') ? t.substring(0, t.length - 1) : t;
}

// ---------------------------------------------------------------- periods

/// One row of §4.2: a period a hire is priced by, in every form a screen draws it.
class ListingPeriodWords {
  const ListingPeriodWords({required this.chip, required this.pill, required this.priceLabel, required this.card, required this.wantedCard});

  /// The choice in the form: «باليوم».
  final String chip;

  /// What follows a number: «ريال / يوم».
  final String pill;

  /// The price field's label: «سعر الإيجار لليوم الواحد».
  final String priceLabel;

  /// A rent with no price, on a card: «إيجار يومي».
  final String card;

  /// A wanted rent with no budget, on a card: «استئجار يومي».
  final String wantedCard;
}

/// The six periods, in the order the form draws them (§4.2). Every one is a time unit ([ListingPriceUnit.isTimed]).
const List<ListingPriceUnit> kListingPeriods = <ListingPriceUnit>[
  ListingPriceUnit.perHour,
  ListingPriceUnit.perDay,
  ListingPriceUnit.perWeek,
  ListingPriceUnit.perMonth,
  ListingPriceUnit.perSixMonths,
  ListingPriceUnit.perYear,
];

const Map<ListingPriceUnit, ListingPeriodWords> kListingPeriodWords = <ListingPriceUnit, ListingPeriodWords>{
  ListingPriceUnit.perHour: ListingPeriodWords(
      chip: 'بالساعة', pill: 'ريال / ساعة', priceLabel: 'سعر الإيجار للساعة الواحدة', card: 'إيجار بالساعة', wantedCard: 'استئجار بالساعة'),
  ListingPriceUnit.perDay: ListingPeriodWords(
      chip: 'باليوم', pill: 'ريال / يوم', priceLabel: 'سعر الإيجار لليوم الواحد', card: 'إيجار يومي', wantedCard: 'استئجار يومي'),
  ListingPriceUnit.perWeek: ListingPeriodWords(
      chip: 'بالأسبوع', pill: 'ريال / أسبوع', priceLabel: 'سعر الإيجار للأسبوع الواحد', card: 'إيجار أسبوعي', wantedCard: 'استئجار أسبوعي'),
  ListingPriceUnit.perMonth: ListingPeriodWords(
      chip: 'بالشهر', pill: 'ريال / شهر', priceLabel: 'سعر الإيجار للشهر الواحد', card: 'إيجار شهري', wantedCard: 'استئجار شهري'),
  ListingPriceUnit.perSixMonths: ListingPeriodWords(
      chip: 'لستة أشهر', pill: 'ريال / 6 أشهر', priceLabel: 'سعر الإيجار لستة أشهر', card: 'إيجار لستة أشهر', wantedCard: 'استئجار لستة أشهر'),
  ListingPriceUnit.perYear: ListingPeriodWords(
      chip: 'بالسنة', pill: 'ريال / سنة', priceLabel: 'سعر الإيجار للسنة الواحدة', card: 'إيجار سنوي', wantedCard: 'استئجار سنوي'),
};

/// The words of [unit] as a period, or null when it is not one (`total`, `perUnit`, `unstated`).
ListingPeriodWords? listingPeriodWords(ListingPriceUnit unit) => kListingPeriodWords[unit];

// ------------------------------------------------- status and the parties

/// «متاح» / «محجوز» / «تم البيع» and what each is called on a rent and on a wanted post (§4.3). [forChoice] asks for the word where a person
/// PICKS the state («عروضي»'s sheet, the toast): a wanted post that is open has no word on a public list (the board shows nothing for it), but it
/// is offered as «مفتوح» where its owner chooses (a wish is open, not «available»: lead's decision on the review of 47417af6c).
String listingStatusWord(ListingMode mode, ListingDealStatus status, {bool forChoice = false}) {
  switch (mode) {
    case ListingMode.sale:
      switch (status) {
        case ListingDealStatus.available:
          return 'متاح';
        case ListingDealStatus.reserved:
          return 'محجوز';
        case ListingDealStatus.sold:
          return 'تم البيع';
      }
    case ListingMode.rent:
      switch (status) {
        case ListingDealStatus.available:
          return 'متاح للتأجير';
        case ListingDealStatus.reserved:
          return 'محجوز';
        case ListingDealStatus.sold:
          return 'تم التأجير';
      }
    case ListingMode.wantedBuy:
    case ListingMode.wantedRent:
      switch (status) {
        case ListingDealStatus.available:
          return forChoice ? 'مفتوح' : '';
        case ListingDealStatus.reserved:
          return 'قيد الاتفاق';
        case ListingDealStatus.sold:
          return 'تمت تلبية الطلب';
      }
  }
}

/// A RENTED good's way back (goods B10, the rent half, RT2; owner, 25 Nov 2026, D3: a rented good is closed until its owner makes it
/// available for rent again): on «عروضي»'s sheet of a rent that is «تم التأجير», «متاح للتأجير» reads this, the words every rental's
/// notice points to (0561). The toast after it keeps «متاح للتأجير».
const String kListingRentAgain = 'متاح للتأجير مرة أخرى';

/// «تم تحديث حالة الإعلان: محجوز»: what «عروضي» says after the seller changes the state (it said «تم تفعيل العرض», which is not what happened).
String listingStatusChangedToast(ListingMode mode, ListingDealStatus status) =>
    'تم تحديث حالة الإعلان: ${listingStatusWord(mode, status, forChoice: true)}';

/// The two people on a good (§4.3): who published it and who is on the other side.
class ListingParties {
  const ListingParties({required this.publisher, required this.other});

  /// «البائع» / «المؤجّر» / «صاحب الطلب».
  final String publisher;

  /// «المشتري» / «المستأجر» / «المورّد» (a wanted buy) or «المؤجّر» (a wanted rent).
  final String other;
}

ListingParties listingParties(ListingMode mode) {
  switch (mode) {
    case ListingMode.sale:
      return const ListingParties(publisher: 'البائع', other: 'المشتري');
    case ListingMode.rent:
      return const ListingParties(publisher: 'المؤجّر', other: 'المستأجر');
    case ListingMode.wantedBuy:
      return const ListingParties(publisher: 'صاحب الطلب', other: 'المورّد');
    case ListingMode.wantedRent:
      return const ListingParties(publisher: 'صاحب الطلب', other: 'المؤجّر');
  }
}

/// What a guest is told when they tap «مراسلة»: «الرجاء تسجيل الدخول لمراسلة البائع» / «… المؤجّر» / «… صاحب الطلب».
String listingGuestMessageToast(ListingMode mode) => 'الرجاء تسجيل الدخول لمراسلة ${listingParties(mode).publisher}';

/// The platform's undertaking under a good, in the words of the two parties it is about. The sale's is the sentence the site has always said,
/// verbatim; the others change the parties and the verb («الشراء» is not what a hirer does) and keep every other word.
String listingMediationNote(ListingMode mode) {
  final ListingParties p = listingParties(mode);
  final String check;
  switch (mode) {
    case ListingMode.sale:
      check = 'تحقق من المواصفات والكمية قبل الشراء';
    case ListingMode.rent:
      check = 'تحقق من المواصفات والمدة قبل الاستئجار';
    case ListingMode.wantedBuy:
      check = 'تحقق من المواصفات والكمية قبل الاتفاق';
    case ListingMode.wantedRent:
      check = 'تحقق من المواصفات والمدة قبل الاتفاق';
  }
  return 'المنصة وسيط عرض فقط ولا تكون طرفًا في التعاقد بين ${p.publisher} و${p.other}. $check، واطلب فاتورة عند الاستلام.';
}

// ------------------------------------------------- the publish form (§3)

// Every word step 1 and step 3 of the publish form say, by mode, word for word from the plan's §3.1 and §3.3 (owner's GO of 25 Nov 2026). The form draws
// them and asks nothing else of a screen; a test holds each to the plan. Where the plan gave a sentence for the sale and said «(wanted: …)» only for the
// parts that differ, the rest is the sale's.

/// The three chips of step 1 (§3.1): «للبيع», «للإيجار», «مطلوب». A type never rented has two.
enum ListingOfferChoice { sale, rent, wanted }

extension ListingOfferChoiceInfo on ListingOfferChoice {
  String get label {
    switch (this) {
      case ListingOfferChoice.sale:
        return 'للبيع';
      case ListingOfferChoice.rent:
        return 'للإيجار';
      case ListingOfferChoice.wanted:
        return 'مطلوب';
    }
  }
}

/// «نوع المعروض» of a sale or a hire, «نوع المطلوب» of a wish (goods D1): the words about the item follow the mode, as the page's title does; with no mode
/// chosen yet the sale's, as the title's.
String listingFamilyLabel({required bool wanted}) => wanted ? 'نوع المطلوب' : 'نوع المعروض';
String listingFamilyHint({required bool wanted}) => 'اختر ما ينطبق على ما ${wanted ? 'تطلبه' : 'تعرضه'}: مواد بناء، أو معدة، أو عدة وأداة، أو قطعة غيار';
const String kFormGroupLabel = 'القسم';
const String kFormGroupHint = 'القسم يحدد أين يظهر إعلانك في السوق';
const String kFormTypeLabel = 'الصنف';
String listingTypeHint({required bool wanted}) => 'اختر الأقرب لما ${wanted ? 'تطلبه' : 'تعرضه'}، فالأسئلة التالية تتغير حسبه';

/// «نوع الإعلان», not «نوع العرض»: its chips are للبيع، للإيجار and مطلوب, and a wish is an ad, not an offer (goods D1).
const String kFormOfferLabel = 'نوع الإعلان';
const String kFormWantedKindLabel = 'ماذا تطلب؟';
const String kFormWantedKindHint = 'الشراء يُسعَّر بالوحدة، والاستئجار يُسعَّر بالمدة';

/// Under «نوع الإعلان». A type never rented offers two chips, so it does not describe the third, and says why there are two.
String listingOfferHint({required bool rentable}) => rentable
    ? 'للبيع: تبيع ما تملك. للإيجار: تؤجّره بسعر لكل مدة. مطلوب: تبحث عمّن يبيعك أو يؤجّرك'
    : 'للبيع: تعرض ما تملكه للبيع. مطلوب: تبحث عمّن يبيعك ما تحتاجه. هذا الصنف لا يُعرض للإيجار.';

/// The two chips after «مطلوب» (§3.1): the buying and the hiring.
const String kFormWantedBuyChip = 'شراء';
const String kFormWantedRentChip = 'استئجار';

/// What stands where the two chips would, for a type that is never rented.
const String kFormWantedBuyOnly = 'مطلوب للشراء';

/// Under a «مطلوب» pick.
const String kFormWantedNote = 'إعلان «مطلوب» يصف ما تبحث عنه، والميزانية فيه اختيارية';

const String kFormErrorGroup = 'اختر القسم';
const String kFormErrorType = 'اختر الصنف';
const String kFormErrorOffer = 'اختر نوع الإعلان: للبيع أو للإيجار أو مطلوب';
const String kFormErrorWantedKind = 'اختر ما تطلبه: شراء أو استئجار';

/// The title of step 3 (§3.3), by mode. With no offer picked yet the sale's.
String listingStepThreeTitle(ListingMode? mode) {
  switch (mode) {
    case null:
    case ListingMode.sale:
      return 'الكمية والسعر';
    case ListingMode.rent:
      return 'مدة الإيجار والسعر';
    case ListingMode.wantedBuy:
      return 'الكمية والميزانية';
    case ListingMode.wantedRent:
      return 'مدة الاستئجار والميزانية';
  }
}

/// The line under «مواصفات {الصنف}» in step 2 (§3.2), by mode and by whether the mode asks anything required, so the line is never
/// false: a sale and a hire always ask «الحالة», which is required; a wish asks nothing required unless it is a purchase («نطاق الطلب») or an «أخرى» type («حدد الصنف»).
String listingStepTwoLine(ListingMode mode, String typeLabel, {required bool anyRequired}) {
  if (!mode.isWanted) return 'أسئلة عن $typeLabel. المعلَّم بـ * مطلوب، والباقي يزيد وضوح إعلانك';
  return anyRequired
      ? 'أسئلة عن $typeLabel. المعلَّم بـ * مطلوب، والباقي اختياري ويساعد البائعين على فهم ما تحتاجه'
      : 'أسئلة عن $typeLabel. كلها اختيارية، وتساعد البائعين على فهم ما تحتاجه';
}

/// «للطن الواحد» from «الطن الواحد»: «ل» + «ال…» is «لل…», and a noun that itself begins with a lam shares it with the article's: «اللتر الواحد» is «للتر الواحد»,
/// two lams, never three («اللوح» → «للوح», «اللفة» → «للفة»).
String _forEach(String each) {
  if (each.startsWith('الل')) return 'ل${each.substring(2)}';
  if (each.startsWith('ال')) return 'لل${each.substring(2)}';
  return 'ل$each';
}

/// What follows «سعر الإيجار » in a period's price label: «لليوم الواحد», «لستة أشهر».
String _periodFor(ListingPriceUnit period) => listingPeriodWords(period)!.priceLabel.replaceFirst('سعر الإيجار ', '');

/// «اليوم الواحد», «ستة أشهر»: the period without its «ل».
String _periodEach(ListingPriceUnit period) {
  final String forEach = _periodFor(period);
  if (forEach.startsWith('لل')) return 'ال${forEach.substring(2)}';
  return forEach.startsWith('ل') ? forEach.substring(1) : forEach;
}

/// The unit field's label and the line under it (§3.3).
String listingUnitFieldLabel(ListingMode mode) => mode == ListingMode.wantedBuy ? 'الوحدة' : 'وحدة البيع';

String listingUnitFieldHint(ListingMode mode) => mode == ListingMode.wantedBuy
    ? 'الوحدة التي تُحسب بها الكمية التي تطلبها'
    : 'الوحدة التي تُحسب بها الكمية والسعر، مثل الطن أو الكيس أو المتر المربع';

/// A type sold in one unit only has it picked, and says so, and what to write: «يُباع هذا الصنف بالوحدة، فاكتب عدد الوحدات المتوفرة»; a wish says
/// «يُطلب هذا الصنف بالوحدة، فاكتب عدد الوحدات التي تحتاجها» (the owner's final words of 26 Nov 2026). The unit is said in its chip and its definite plural,
/// so a type sold only by the cubic metre reads «يُباع هذا الصنف بالمتر المكعب، فاكتب عدد الأمتار المكعبة المتوفرة».
String listingFixedUnitLine(ListingMode mode, String unit) => mode == ListingMode.wantedBuy
    ? 'يُطلب هذا الصنف ${listingUnitChip(unit)}، فاكتب عدد ${listingUnitPlural(unit)} التي تحتاجها'
    : 'يُباع هذا الصنف ${listingUnitChip(unit)}، فاكتب عدد ${listingUnitPlural(unit)} المتوفرة';

/// What a number field says while it is greyed: nothing to count in, nothing to be per, and what to do next (the owner's final words of 26 Nov 2026).
String listingPickFirst(ListingMode mode) {
  switch (mode) {
    case ListingMode.sale:
      return 'اختر وحدة البيع أولًا، ثم اكتب الكمية والسعر';
    case ListingMode.rent:
      return 'اختر مدة الإيجار أولًا، ثم اكتب سعرها';
    case ListingMode.wantedBuy:
      return 'اختر الوحدة أولًا، ثم اكتب الكمية والميزانية';
    case ListingMode.wantedRent:
      return 'اختر مدة الاستئجار أولًا، ثم اكتب ميزانيتك لها';
  }
}

String listingPeriodFieldLabel(ListingMode mode) => mode == ListingMode.wantedRent ? 'مدة الاستئجار' : 'مدة التسعير';

String listingPeriodFieldHint(ListingMode mode) => mode == ListingMode.wantedRent
    ? 'اختر المدة التي تريد الاستئجار بها'
    : 'اختر المدة التي تحدد سعرها، ويظهر السعر في إعلانك لكل مدة منها';

String listingQuantityLabel(ListingMode mode) => mode == ListingMode.wantedBuy ? 'الكمية المطلوبة' : 'الكمية المتوفرة';

String listingQuantityHint(ListingMode mode, String unit) => mode == ListingMode.wantedBuy
    ? 'اكتب عدد ${listingUnitPlural(unit)} التي تحتاجها'
    : 'اكتب عدد ${listingUnitPlural(unit)} المتوفرة للبيع الآن';

/// The quantity's hint in «تعديل» on a good deals sold out (goods PT2c, partial plan §2.6): the box opens empty, and the hint says why
/// before it says what to write.
const String kListingRestateHint = 'بيعت الكمية السابقة كلها. اكتب الكمية المتوفرة الآن';

const String kFormMinOrderLabel = 'أقل كمية للطلب';

String listingMinOrderHint(String unit) =>
    'أقل عدد من ${listingUnitPlural(unit)} تقبل بيعه في الطلب الواحد. اتركه فارغًا إن كنت تبيع أي كمية';

/// The price field's label (§3.3): «سعر الطن الواحد», «سعر الإيجار لليوم الواحد», «ميزانيتك للطن الواحد (اختياري)», «ميزانيتك لليوم الواحد (اختياري)».
/// Before there is a unit or a period to be per, «السعر» / «ميزانيتك (اختياري)».
String listingPriceFieldLabel(ListingMode mode, {String unit = '', ListingPriceUnit? period}) {
  switch (mode) {
    case ListingMode.sale:
      return unit.isEmpty ? 'السعر' : 'سعر ${listingUnitEach(unit)}';
    case ListingMode.rent:
      return period == null ? 'السعر' : listingPeriodWords(period)!.priceLabel;
    case ListingMode.wantedBuy:
      return unit.isEmpty ? 'ميزانيتك (اختياري)' : 'ميزانيتك ${_forEach(listingUnitEach(unit))} (اختياري)';
    case ListingMode.wantedRent:
      return period == null ? 'ميزانيتك (اختياري)' : 'ميزانيتك ${_periodFor(period)} (اختياري)';
  }
}

/// The pill inside the price field: «ريال / طن», «ريال / يوم». '' while nothing is picked.
String listingPricePill(ListingMode mode, {String unit = '', ListingPriceUnit? period}) {
  if (mode.isTimed) return period == null ? '' : listingPeriodWords(period)!.pill;
  return unit.isEmpty ? '' : 'ريال / ${listingUnitPill(unit)}';
}

/// The line under the price field. Needs the unit, or the period, the mode is priced by.
String listingPriceHint(ListingMode mode, {String unit = '', ListingPriceUnit? period}) {
  switch (mode) {
    case ListingMode.sale:
      return 'اكتب سعر ${listingUnitEach(unit)} بالريال، لا سعر الكمية كلها. اتركه فارغًا ليظهر «السعر عند الطلب»';
    case ListingMode.rent:
      return 'اكتب سعر تأجير ${_periodEach(period!)} بالريال. اتركه فارغًا ليظهر «السعر عند الطلب»';
    case ListingMode.wantedBuy:
      return 'السعر الذي تقبل الشراء به ${_forEach(listingUnitEach(unit))}. اختياري، ويساعد البائعين على الرد بعروض مناسبة';
    case ListingMode.wantedRent:
      return 'المبلغ الذي تقبل دفعه ${_periodFor(period!)}. اختياري';
  }
}

/// «سيظهر في إعلانك: 900 ريال / طن»: what the card will say, which is the card's own reader's word for it.
String listingPricePreview(String priceLabel) => 'سيظهر في إعلانك: $priceLabel';

/// Under the price of a sale once both it and the quantity are typed: the absurd total a seller who wrote the price of the whole lot shows (S10).
String listingTotalHelper(num quantity, num pricePerUnit) =>
    'قيمة الكمية المتوفرة كلها بهذا السعر: ${listingMoney((quantity * pricePerUnit * 100).round() / 100)} ريال';

/// An old sale priced as a total, opened to be edited (§2.3): its price is emptied, and this says what it was, what the ad shows now, and what to write (the
/// owner's final words of 26 Nov 2026). A wish to buy that was budgeted as a whole says «ميزانيتك» and «الميزانية» for the «سعرك» and «السعر». The unit is the
/// words file's: its pill after «لكل», and «الطن الواحد» as it is («سعر الطن الواحد») or with its «ل» («للطن الواحد», «للوح الواحد», never «لللوح»).
String listingOldTotalNote(num total, String unit, {bool wanted = false}) {
  final bool none = unit.trim().isEmpty;
  final String each = none ? 'الوحدة الواحدة' : listingUnitEach(unit);
  final String pill = none ? 'وحدة' : listingUnitPill(unit);
  return wanted
      ? 'كانت ميزانيتك محفوظة للكمية كلها (${listingMoney(total)} ريال)، والإعلان يعرض الميزانية الآن لكل $pill. اكتب ميزانيتك ${_forEach(each)}'
      : 'كان سعرك محفوظًا للكمية كلها (${listingMoney(total)} ريال)، والإعلان يعرض السعر الآن لكل $pill. اكتب سعر $each';
}

/// An old wish to rent budgeted as a whole, opened to be edited: its budget is emptied, and this says what it was. Its «per» is the period the seller picks next.
String listingOldBudgetPeriodNote(num total) =>
    'كانت ميزانيتك محفوظة كمبلغ إجمالي (${listingMoney(total)} ريال)، والإعلان يعرض الميزانية الآن لكل مدة. اختر مدة الاستئجار، ثم اكتب ميزانيتك لها';

const String kFormNegotiableLabel = 'السعر قابل للتفاوض';
/// Under the switch of a SALE: the person who sees it is a buyer. A hire's is read by a hirer (`kFormNegotiableHintRent`); a wish draws no switch.
const String kFormNegotiableHint = 'يظهر للمشتري أنك تقبل التفاوض على السعر';
const String kFormNegotiableHintRent = 'يظهر للمستأجر أنك تقبل التفاوض على السعر';

// Step 3's errors (§3.3). The unit is said in the word its chip carries.
String listingErrorUnit(ListingMode mode) => mode == ListingMode.wantedBuy ? 'اختر الوحدة' : 'اختر وحدة البيع';

String listingErrorQuantity(ListingMode mode, String unit) => mode == ListingMode.wantedBuy
    ? 'اكتب الكمية المطلوبة ${listingUnitChip(unit)}'
    : 'اكتب الكمية المتوفرة ${listingUnitChip(unit)}';

/// A counted unit takes whole numbers: a quantity or a lowest order that carries a fraction (typed under a ton, kept after the unit became a bag) says so, in the
/// unit's own definite plural («تُحسب الأكياس بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3»), and is not read as «أكبر من الكمية» (the owner's final words of
/// 26 Nov 2026).
String listingErrorWholeNumber(String unit) => 'تُحسب ${listingUnitPlural(unit)} بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3';

/// Both counts are said as the page says them ([listingCount], NOMINATIVE: they stand as a subject and a predicate): «أقل كمية للطلب (طنان) أكبر من
/// الكمية المتوفرة (طن واحد)», «(10 أطنان)», «(8 أمتار طولية)», never «(2 طن)».
///
/// A count that opens with a number keeps its number and its unit on one line, with a no-break space between them: «(5 أطنان)» is never broken inside its bracket at a narrow
/// width into «(5» and «أطنان)» (review NIT1). The words themselves are the same.
String listingErrorMinOrder(num minOrder, num quantity, String unit) =>
    'أقل كمية للطلب (${_numberAndUnitTogether(listingCount(minOrder, unit, null, grammaticalCase: ArCase.nom))}) أكبر من الكمية المتوفرة (${_numberAndUnitTogether(listingCount(quantity, unit, null, grammaticalCase: ArCase.nom))})';

/// [count] with the space after its leading number (and only that one) a no-break space; a count with no number («طنان», «طن واحد») is returned as it is.
String _numberAndUnitTogether(String count) => count.replaceFirstMapped(RegExp(r'^(\d\S*) '), (Match m) => '${m[1]}\u00A0');

/// [listingCount], with its number and its unit kept on one line (a no-break space between them, as [listingErrorMinOrder]'s): for a count
/// said inside a sentence or a bracket that a narrow dialog may break («(380 كيسًا)», goods PT2a's seller's dialog).
String listingCountTogether(num n, String? unitKey, String? unitRaw, {required ArCase grammaticalCase}) =>
    _numberAndUnitTogether(listingCount(n, unitKey, unitRaw, grammaticalCase: grammaticalCase));

String listingErrorPeriod(ListingMode mode) => mode == ListingMode.wantedRent ? 'اختر مدة الاستئجار' : 'اختر مدة التسعير';

const String kFormErrorPrice = 'اكتب السعر بالأرقام بالريال، أو اتركه فارغًا ليظهر «السعر عند الطلب»';

// The draft and the edit (§10).
/// [date] is `25/11/2026`. The last clause names the button the banner carries beside it (the owner's final words of 26 Nov 2026).
String listingDraftRestored(String date) => 'استعدنا إعلانك الذي لم يُرسل بعد (حُفظ في $date). أكمله من حيث توقفت، أو اختر «ابدأ من جديد»';
const String kFormStartOver = 'ابدأ من جديد';
const String kFormWantedDropsPhotos = 'إعلان «مطلوب» لا يحمل صورًا، وستُزال صور هذا الإعلان. متابعة؟';
const String kFormContinue = 'متابعة';
const String kFormCancel = 'إلغاء';
