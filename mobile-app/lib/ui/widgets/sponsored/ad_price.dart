// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../../data/models/json_parsing.dart' show parseLoosePrice;
import '../properties/property_facts.dart' show groupThousands;

/// A plain number as a sponsored advert's author typed it: digits (Latin, Arabic-Indic or Eastern Arabic) and, between two groups, one of
/// the separators `parseLoosePrice` reads («5,000», «5.000.000», «٥٬٠٠٠», «1.5»). No space, no letter: a word anywhere in the text makes
/// it the author's own sentence.
final RegExp _plainNumber = RegExp(r'^[0-9٠-٩۰-۹]+(?:[.,٫٬][0-9٠-٩۰-۹]+)*$');

/// One group of one to three digits, ONE dot (or the Arabic decimal separator «٫»), then exactly three digits: «1.500», «10.000», «2٫500». Typed
/// by someone who writes a thousand with a dot, it is a thousands mark, not a decimal point — but `parseLoosePrice` reads a single dot as a
/// decimal («1.500» is 1.5), so a price drawn from its number would say a thousand times less than the author wrote.
final RegExp _thousandsDot = RegExp(r'^[0-9٠-٩۰-۹]{1,3}[.٫][0-9٠-٩۰-۹]{3}$');

final RegExp _digit = RegExp(r'[0-9٠-٩۰-۹]');

/// The most digits a number can have and still be read back exactly: a double holds 15 decimal digits without changing one, and past about 21
/// whole digits `toString` writes it in exponent form («1.2e+24»). The price column allows 40 characters.
const int _exactDigits = 15;

/// What an advert's price says on every surface that draws it (the card, the form's preview of the card, the page, the share line): the owner,
/// 25 Nov 2026, first-hand, pathwalk item 38 «fix it» — the price «25» read as the number alone, where every other price in the app says what it
/// is in.
///
/// The field is the author's free text («حسب الاتفاق», «٥٠٠٠ ريال قابل للتفاوض»), so only what is a PLAIN NUMBER gets the app's price form:
/// grouped in thousands with the Latin digits the property price uses ([groupThousands]) and «ريال» after it, «5,000 ريال». Text with a word in
/// it is left exactly as typed: it already says what it is, and a currency added to it («5000 للمتر ريال») would say it wrong. Empty is empty.
///
/// A number with a dot as its thousands mark («1.500», «10.000») keeps its digits as typed, with «ريال» after them: the number it parses to is
/// not the number the author wrote ([_thousandsDot]), so it is not grouped from the parsed number. So does a number of more than 15 digits
/// ([_exactDigits]): redrawn from its double it would lose its last digits or come out as «1.2e+24».
String adPriceLabel(String text) {
  final String typed = text.trim();
  if (typed.isEmpty || !_plainNumber.hasMatch(typed)) return typed;
  if (_thousandsDot.hasMatch(typed) || _digit.allMatches(typed).length > _exactDigits) return '$typed ريال';
  final num? amount = parseLoosePrice(typed);
  return amount == null ? typed : '${groupThousands(amount)} ريال';
}
