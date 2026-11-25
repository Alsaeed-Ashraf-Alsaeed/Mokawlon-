// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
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
  return 'المنصة وسيط عرض فقط ولا تكون طرفاً في التعاقد بين ${p.publisher} و${p.other}. $check، واطلب فاتورة عند الاستلام.';
}
