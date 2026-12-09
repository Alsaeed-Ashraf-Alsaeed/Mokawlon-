// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/deals_api.dart';
import '../../../data/form_number_text.dart';
import '../../../data/marketplace/listing_words.dart' show ArCase, listingCountTogether, listingUnitPill;
import '../../../logic/deal_cubit/deal_cubit.dart';
import '../../../styles/app_theme.dart';
import '../../../styles/my_style.dart';
import '../quotes/step_comment.dart' show isolatedPersonName;
import '../custom_textformfield.dart';
import '../marked_field.dart';
import '../marketplace/form_number_formatter.dart';
import '../number_box_fit.dart' show widestLegalNumberText;
import '../reviews/review_widgets.dart' show ReviewStars, kStarGold;
import 'deal_review_sheet.dart';

// THE PROPERTY DEAL IN THE CHAT (S-A/A-1; owner, 10 Nov 2026: in the chat opened from a property ad "someone will contact them
// through the app with one button; is it done? if yes the other rates and the property is closed"). The words are the contract's
// (contract-deal-rating-profile.md, A-1): the publisher's question and button, the confirmation, the other person's question.

/// The other party's name when the room has none to give.
const String kDealFallbackName = 'الطرف الآخر';

/// The name every one of a deal's sentences says (pathwalk NAME-ISO, 6 Dec 2026): the other party's, trimmed, as ONE isolate
/// ([isolatedPersonName]), so a Latin name such as «Al Waha Contracting & Maintenance Est.» keeps its full stop at its own end inside
/// the Arabic sentence; [kDealFallbackName] bare when the room gives none. The strip and the answer dialog take their name from here and
/// hand it, isolated, to the sentence builders below and to [showDealReviewSheet], which therefore never isolate it again: a second
/// isolate would draw two nested pairs. The builders keep the name as they are given it (the site's tests read their lines).
String dealSaidName(String otherName) => otherName.trim().isEmpty ? kDealFallbackName : isolatedPersonName(otherName);

// GOODS TOO (S-G2; owner, 12 Nov 2026: «goods too, like property, with a button in the chat ... both accepts then the who buys
// can rate the one who published the same as the property»): the same sentences, with «السلعة» where a property's say «العقار».

/// «العقار» or «السلعة»: the one word a deal's sentences change by kind.
String dealThingWord(DealThing thing) => thing == DealThing.good ? 'السلعة' : 'العقار';

/// The kind every one of [candidates] shares, or null when the publisher's ads this person contacted are of both kinds.
DealThing? dealThingOfAll(List<DealCandidate> candidates) {
  final Set<DealThing> kinds = <DealThing>{for (final DealCandidate c in candidates) c.thing};
  return kinds.length == 1 ? kinds.single : null;
}

// A RENTAL (goods B10, the rent half, RT2; owner, 25 Nov 2026, D3: a rental is rated once per rental, and a rented good is closed
// until its owner makes it «متاح للتأجير مرة أخرى»): a good on offer for rent is agreed in a rental's words, «استئجار السلعة» where a
// sale says «أخذ السلعة», on the strip, in the dialog and on the banner, as the server's notices are (0561). A rental is taken whole,
// so only the whole-take sentences have a rental's; a property's, and a deal from a server before RT2, say today's words.

// A WANTED POST (goods B10, the wanted half, 0568; the owner, 9 Dec 2026: «there should be only one rating that the user will give the
// supplier then the ad should be closed whatever happens for this»): its customer asks the supplier who met the need, in a wish's
// words, «تلبية الطلب»; the supplier's yes closes the post for good, and the CUSTOMER rates the supplier ([Deal.rater]). Taken whole,
// so only the whole-take sentences have a wish's. A «مطلوب» PROPERTY is one too since 0570 (the owner, 9 Dec 2026: «3-a wanted
// propterties like wanted goods the customer rates the supplier»): a wish's words are the same for both kinds, so they never ask
// which kind the post is.

/// What the deal does: «أخذ العقار», «أخذ السلعة», a rental's «استئجار السلعة», or a wish's «تلبية الطلب».
String _taking(DealThing thing, bool rent, [bool wish = false]) => wish
    ? 'تلبية الطلب'
    : thing != DealThing.good
        ? 'أخذ ${dealThingWord(thing)}'
        : rent
            ? 'استئجار السلعة'
            : 'أخذ السلعة';

/// The same, said of the person named: «أخذت العقار», «أخذت السلعة», «استأجرت السلعة», or «لبّيت الطلب».
String _took(DealThing thing, bool rent, [bool wish = false]) => wish
    ? 'لبّيت الطلب'
    : thing != DealThing.good
        ? 'أخذت ${dealThingWord(thing)}'
        : rent
            ? 'استأجرت السلعة'
            : 'أخذت السلعة';

/// Whether every one of [candidates] is a good on offer for rent. A list with a sale in it, or a property, is not.
bool dealRentOfAll(List<DealCandidate> candidates) =>
    candidates.isNotEmpty && candidates.every((DealCandidate c) => c.thing == DealThing.good && c.rent);

/// Whether every one of [candidates] is a wanted post of the caller's: a good (0568) or a property (0570).
bool dealWishOfAll(List<DealCandidate> candidates) => candidates.isNotEmpty && candidates.every((DealCandidate c) => c.wish);

String dealProposeTitle(String name) => 'اتفقت مع $name؟';

/// Under the publisher's button; [thing] null when the ads offered are of both kinds. [rent]: every ad offered is a good for rent.
/// [wish]: every ad offered is a wanted post, whose customer rates the supplier, so the line turns round.
String dealProposeSubtitle(DealThing? thing, {bool rent = false, bool wish = false}) => wish
    ? 'تأكيد تلبية الطلب يتيح لك تقييمه، وتقييمك يظهر للجميع ويساعدهم على اختيار من يتعاملون معه'
    : '${thing == null ? 'تأكيد الاتفاق' : 'تأكيد ${_taking(thing, rent)}'} يتيح له تقييمك، وتقييمك يظهر للجميع فيزيد ثقتهم بك';

/// The publisher's subtitle over the ads offered: one kind and one mode names the taking; goods for sale and for rent together, a
/// wanted post beside an offer (of either kind), like a property and a good together, say «تأكيد الاتفاق». Wanted posts only, of
/// either kind or both, say a wish's line.
String dealProposeSubtitleOf(List<DealCandidate> candidates) {
  final DealThing? thing = dealThingOfAll(candidates);
  final bool rent = dealRentOfAll(candidates), wish = dealWishOfAll(candidates);
  final bool mixedModes =
      (!rent && candidates.any((DealCandidate c) => c.rent)) || (!wish && candidates.any((DealCandidate c) => c.wish));
  return dealProposeSubtitle(mixedModes ? null : thing, rent: rent, wish: wish);
}
const String kDealProposeButton = 'تم الاتفاق';

/// Which ads, when more than one of the publisher's was contacted by this person (at most five).
String dealSeveralAds(int count) =>
    count == 2 ? 'تواصل معك بشأن إعلانين من إعلاناتك' : 'تواصل معك بشأن $count إعلانات من إعلاناتك';

/// The dialog's title, by the kind of the ad picked in it.
String dealDialogTitle(DealThing thing, {bool rent = false, bool wish = false}) => 'تأكيد ${_taking(thing, rent, wish)}';

/// [rent]: the ad is a good for rent, closed until its owner puts it back on offer (D3). [wish]: a wanted post, closed for good once the
/// supplier says yes, and then its customer rates the supplier.
String dealDialogBody(String name, {bool rent = false, bool wish = false}) => wish
    ? 'سيُغلق طلبك نهائيًا بعد أن يؤكد $name أنه لبّاه، ثم يمكنك تقييمه. التقييمات تظهر للآخرين وتساعدهم على اختيار من يتعاملون معه.'
    : '${rent ? 'سيُغلق الإعلان حتى تختار «متاح للتأجير مرة أخرى» في «عروضي»' : 'سيُغلق الإعلان'}، ويُطلب من $name تأكيد الأمر ثم تقييمك. التقييمات تظهر للآخرين على إعلاناتك وتزيد ثقة الناس بك.';
const String kDealDialogPick = 'اختر الإعلان الذي اتفقتما عليه';
const String kDealDialogConfirm = 'تأكيد';
const String kDealDialogBack = 'رجوع';

// A good taken in parts (goods PT2a; partial plan §3.1): the seller says how much the person named took. Each count is said by
// `listingCountTogether` in the case its place in the sentence needs (nominative in a bracket, accusative after «أخذ»).
String dealDialogHowMuch(String name, String title) => 'كم أخذ $name من «$title»؟';

/// The first choice: all that is free. «كل المتوفر الآن» when some of the good is held by another buyer's open proposal ([reserved]):
/// then what is free is not all the good has.
String dealDialogAll(String free, {required bool reserved}) => reserved ? 'كل المتوفر الآن ($free)' : 'الكمية كلها ($free)';
const String kDealDialogPart = 'جزء منها';
const String kDealDialogAmountLabel = 'الكمية التي أخذها';
String dealDialogAmountHint(String free) => 'المتوفر الآن $free، ويبقى الباقي معروضًا في إعلانك.';

/// The body for an amount that leaves some of the good on offer ([left], nominative; [taken], accusative). An amount that is all the good
/// has closes the ad, and says [dealDialogBody].
String dealDialogPartBody(String name, String left, String taken) =>
    'يبقى إعلانك معروضًا بالباقي ($left)، ويُطلب من $name تأكيد أنه أخذ $taken ثم تقييمك. التقييمات تظهر للآخرين على إعلاناتك وتزيد ثقة الناس بك.';

/// What a part take does to the price (0555's rule, the candidate's `priceClears` / `priceIsText`): said under the part body only.
const String kDealDialogPriceClears = 'سعرك الحالي لا يُحسب لكل وحدة، فسيظهر الباقي بـ«السعر عند الطلب» حتى تعدّل السعر من «عروضي».';
const String kDealDialogPriceIsText = 'سعرك مكتوب بكلماتك، فسيظهر الباقي بـ«السعر عند الطلب» حتى تعدّل السعر من «عروضي».';

// The amount box's sentences, under it in the form's red frame (a mark, a second point and «a.bc0» say the form's own, `numberBoxSentence`).
const String kDealAmountEmpty = 'اكتب الكمية التي أخذها';
const String kDealAmountZero = 'اكتب كمية أكبر من صفر';
const String kDealAmountWhole = 'اكتب العدد بلا كسور';
String dealAmountAboveFree(String free) => 'الكمية أكبر من المتوفر الآن ($free)';

String dealWaitingText(String name, String title, {DealThing thing = DealThing.property, bool rent = false, bool wish = false}) {
  if (wish) return 'بانتظار تأكيد $name لتلبية الطلب${_ad(title)}';
  final bool renting = rent && thing == DealThing.good;
  return title.isEmpty
      ? 'بانتظار تأكيد $name ل${_taking(thing, rent)}'
      : 'بانتظار تأكيد $name ${renting ? 'لاستئجار' : 'لأخذ'} «$title»';
}
const String kDealWithdraw = 'سحب الطلب';

String dealAnswerTitle(String name, {DealThing thing = DealThing.property, bool rent = false, bool wish = false}) =>
    wish ? '$name يؤكد أنك لبّيت طلبه. هل هذا صحيح؟' : '$name يؤكد أنك ${_took(thing, rent)}. هل هذا صحيح؟';
String dealYes(DealThing thing, {bool rent = false, bool wish = false}) => 'نعم، ${_took(thing, rent, wish)}';

/// Under a wish's question, in the band and in the dialog: what the supplier's yes does, before it is pressed (plan W35: it is final).
const String kDealWishYesNote = 'تأكيدك يُغلق طلبه نهائيًا ويتيح له تقييمك.';
const String kDealNo = 'لا';
/// The dialog's third answer (E6): not now. The band in the top card keeps asking.
const String kDealLater = 'لاحقًا';

String _ad(String title) => title.isEmpty ? '' : ' «$title»';
String dealConfirmedOwner(String name, String title, {bool wish = false}) =>
    'تم الاتفاق مع $name وأُغلق ${wish ? 'الطلب' : 'الإعلان'}${_ad(title)}';
String dealConfirmedTaker(String title, {DealThing thing = DealThing.property, bool rent = false, bool wish = false}) =>
    'أكدت ${_taking(thing, rent, wish)} وأُغلق الإعلان${_ad(title)}';
String dealDeclinedOwner(String name, String title, {DealThing thing = DealThing.property, bool rent = false, bool wish = false}) =>
    '$name لم يؤكد ${_taking(thing, rent, wish)}${_ad(title)}';

// A good's deal that says how much it takes (goods PT2b; partial plan §3.2): the amount stands where «السلعة» stood, and the ad
// follows it as « من «…»», left out when the card's header names that ad already («لأخذ 120 كيسًا», not «لأخذ 120 كيسًا من
// السلعة»). [amount] and [left] are listingCountTogether's, each in the case its place needs; the choosers below pick it. A deal
// that says no amount (a property, a good taken whole, a server before goods PT1c-c) says the sentences above, word for word.
String _from(String title) => title.isEmpty ? '' : ' من «$title»';
String dealWaitingAmount(String name, String title, String amount) => 'بانتظار تأكيد $name لأخذ $amount${_from(title)}';
String dealAnswerAmount(String name, String title, String amount) => '$name يؤكد أنك أخذت $amount${_from(title)}. هل هذا صحيح؟';

/// The yes to a question that says an amount: «نعم، أخذت 120 كيسًا» would say the amount twice on one band.
const String kDealYesAmount = 'نعم، هذا صحيح';
String dealDeclinedAmount(String name, String title, String amount) => '$name لم يؤكد أخذ $amount${_from(title)}';

/// The seller's confirmed amount that was all the good had: the ad is closed.
String dealConfirmedOwnerAll(String name, String title, String amount) =>
    'تم الاتفاق مع $name على $amount${_from(title)}، وبيعت الكمية كلها فأُغلق الإعلان';

/// The seller's confirmed part: the ad stays on offer with [left]. A server that does not say what is left (none does: a part
/// confirmed always says it) gets the agreement alone, never «وأُغلق الإعلان» for an ad that was not closed.
String dealConfirmedOwnerPart(String name, String title, String amount, String? left) =>
    'تم الاتفاق مع $name على $amount${_from(title)}${left == null ? '' : '، وبقي في إعلانك $left'}';
String dealConfirmedTakerAmount(String title, String amount) => 'أكدت أخذ $amount${_from(title)}';

/// [deal]'s amount in [grammaticalCase], or null when the deal says none.
String? _amountOf(Deal deal, ArCase grammaticalCase) {
  final double? q = deal.quantity;
  return q == null ? null : listingCountTogether(q, deal.unitKey, deal.unitRaw, grammaticalCase: grammaticalCase);
}

// ONE chooser per place, over the deal, so no widget decides which sentence it draws. [name] is the binding's ([dealSaidName]);
// [title] is the ad as the band names it ('' when the card's header names it already).
String dealWaitingOf(Deal deal, String name, String title) {
  final String? amount = _amountOf(deal, ArCase.gen);
  return amount == null
      ? dealWaitingText(name, title, thing: deal.thing, rent: deal.rent, wish: deal.wish)
      : dealWaitingAmount(name, title, amount);
}

/// The question to the person named, and the ad's line under it: today's question names the ad under it, one that says an amount
/// names it inside the sentence, so the line under it is none. [note]: a wish's line on what the yes does ([kDealWishYesNote]).
({String question, String? ad, String? note}) dealAnswerOf(Deal deal, String name, String title) {
  final String? amount = _amountOf(deal, ArCase.acc);
  if (amount != null) return (question: dealAnswerAmount(name, title, amount), ad: null, note: null);
  return (
    question: dealAnswerTitle(name, thing: deal.thing, rent: deal.rent, wish: deal.wish),
    ad: title.isEmpty ? null : '«$title»',
    note: deal.wish ? kDealWishYesNote : null,
  );
}

String dealYesOf(Deal deal) => deal.quantity == null ? dealYes(deal.thing, rent: deal.rent, wish: deal.wish) : kDealYesAmount;

String dealDeclinedOf(Deal deal, String name, String title) {
  final String? amount = _amountOf(deal, ArCase.gen);
  return amount == null
      ? dealDeclinedOwner(name, title, thing: deal.thing, rent: deal.rent, wish: deal.wish)
      : dealDeclinedAmount(name, title, amount);
}

String dealConfirmedOwnerOf(Deal deal, String name, String title) {
  final String? amount = _amountOf(deal, ArCase.gen);
  if (amount == null) return dealConfirmedOwner(name, title, wish: deal.wish);
  if (deal.closes) return dealConfirmedOwnerAll(name, title, amount);
  final double? left = deal.left;
  return dealConfirmedOwnerPart(
      name, title, amount, left == null ? null : listingCountTogether(left, deal.unitKey, deal.unitRaw, grammaticalCase: ArCase.nom));
}

/// Whether the confirmed band's sentence ends with the ad's name, so a line cap cuts that name only: every sentence but the seller's
/// confirmed amount ([dealConfirmedOwnerAll], [dealConfirmedOwnerPart]), which says what became of the ad after it.
bool dealConfirmedCanBeCut(Deal deal) => deal.quantity == null || deal.mine != DealSide.owner;

String dealConfirmedTakerOf(Deal deal, String title) {
  final String? amount = _amountOf(deal, ArCase.gen);
  return amount == null
      ? dealConfirmedTaker(title, thing: deal.thing, rent: deal.rent, wish: deal.wish)
      : dealConfirmedTakerAmount(title, amount);
}

// The rating (S-B): the person who took the property is asked to rate its publisher; both read the rating after. On a wanted post
// (0568) it turns round: its customer rates the supplier who met it ([Deal.rater]).
String dealRateTitle(String name) => 'قيّم $name';
const String kDealRateNote = 'تقييمك يظهر للجميع ويساعدهم على اختيار من يتعاملون معه';
const String kDealRateButton = 'قيّم';
const String kDealRateThanks = 'شكرًا، تم تسجيل تقييمك';
String dealRatedByMe(String name) => 'قيّمت $name';
String dealRatedMe(String name) => '$name قيّمك';

/// What the strip is made of for one reading of a thread, in the order it is drawn.
enum DealBandKind { propose, waiting, answer, confirmed, declined }

class DealBand {
  const DealBand(this.kind, {this.deal, this.candidates = const <DealCandidate>[]});

  final DealBandKind kind;

  /// The deal a waiting, answer, confirmed or declined band is about.
  final Deal? deal;

  /// The ads a propose band offers.
  final List<DealCandidate> candidates;
}

/// The bands for [data], decided here and nowhere in a widget so every state is one line to test:
///  - an OPEN proposal is the only thing drawn: the question to the person named, or the publisher's wait. Whoever is asked
///    comes first even if they have ads of their own to propose (the server reads both ways round).
///  - otherwise, a confirmed deal is told to both sides, a declined one only to the publisher who asked, and the ads that can
///    be proposed make the question;
///  - withdrawn, voided and a state this build does not know draw nothing.
List<DealBand> dealBandsOf(ThreadDeal? data) {
  if (data == null) return const <DealBand>[];
  final Deal? deal = data.deal;
  if (deal != null && deal.phase == DealPhase.proposed) {
    return <DealBand>[DealBand(deal.mine == DealSide.taker ? DealBandKind.answer : DealBandKind.waiting, deal: deal)];
  }
  return <DealBand>[
    if (deal != null && deal.phase == DealPhase.confirmed) DealBand(DealBandKind.confirmed, deal: deal),
    if (deal != null && deal.phase == DealPhase.declined && deal.mine == DealSide.owner) DealBand(DealBandKind.declined, deal: deal),
    if (data.candidates.isNotEmpty) DealBand(DealBandKind.propose, candidates: data.candidates),
  ];
}

/// What a confirmed deal says under its line (S-B): the rating once there is one, to both sides; else, to its RATER ([Deal.rater]:
/// the person who took the property or the good, a wanted post's customer) and only while the server says they may, the question.
/// Decided here, like the bands, so each is one line to test.
enum DealNote { none, rate, rated }

DealNote dealNoteOf(Deal deal) {
  if (deal.review != null) return DealNote.rated;
  return deal.canRate && deal.mine == deal.rater ? DealNote.rate : DealNote.none;
}

/// The rated line, to each side: its rater reads «قيّمت NAME», the other «NAME قيّمك».
String dealRatedLineOf(Deal deal, String name) => deal.mine == deal.rater ? dealRatedByMe(name) : dealRatedMe(name);

/// THE ROOM'S TOP CARD (owner, 13 Nov 2026, first-hand: «make the card better and more compact attached to the top chat to be in
/// the same card as the property about this»): what the conversation is about ([header], the room's ChatAboutBand) and, under it
/// in the SAME card, the deal: the publisher's «تم الاتفاق», the wait, the other person's question, or what came of it. The deal's
/// part draws nothing while [hidden] (the keyboard is up: the conversation keeps its room) and nothing for a thread with no deal;
/// the card draws nothing at all when it has neither. When the advert closed (0447), a line says so between the two
/// ([closedLine]), and a read-only chat offers no deal at all ([deals]).
class DealStrip extends StatelessWidget {
  const DealStrip({
    super.key,
    required this.cubit,
    required this.otherName,
    this.hidden = false,
    this.keyboardUp = false,
    this.header,
    this.aboutAdvertId,
    this.closedLine,
    this.agreed = false,
    this.deals = true,
  });

  final DealCubit cubit;
  final String otherName;

  /// The room says so, not this widget: a Scaffold hands its body a MediaQuery with the keyboard's inset taken out, so only
  /// the page above it can tell the keyboard is up.
  final bool hidden;

  /// [hidden] is because the keyboard is up (and not because the other account is gone, which the room never says here): what the
  /// deal came to is still SAID, in one line, where its band is not drawn. The publisher's open proposal (pathwalk F33, the owner on
  /// 25 Nov 2026: nothing said the person named had not answered), and then its outcome, in the band's own words and with no button:
  /// the refusal «لم يؤكد …» and the closing «تم الاتفاق …» (a withdrawn or voided deal has no band, so it has no line either).
  /// Said to the publisher only: the person who answered knows what they answered.
  final bool keyboardUp;

  /// The card's first row: what the conversation is about. Null for the pair's general conversation, which is about no advert.
  final Widget? header;

  /// The advert the conversation is about. A band about that same advert does not repeat its title: the header says it already.
  final String? aboutAdvertId;

  /// What became of the advert (0447), in the room's words: closed, or closed with the two of them agreed ([agreed]). Drawn
  /// under the header and above the deal; null while the advert is open. Hidden with the deal while [hidden]. The agreed line
  /// is not drawn over a confirmed deal's band, which says the same («تم الاتفاق مع … وأُغلق الإعلان», «أكدت أخذ … وأُغلق
  /// الإعلان») with the rating under it, and the composer below says the rest: the card stays compact (the owner, 13 Nov
  /// 2026). It is drawn where no band says it: a project, which has no deal band, or a deal not read yet.
  final String? closedLine;

  /// [closedLine] says the two of them agreed: drawn as the deal's good news, not as a closing.
  final bool agreed;

  /// Whether any deal is offered or answered here: not in a chat the advert's closing made read-only, where nothing about it
  /// can be proposed or answered (the owner's approved chats plan, 13 Nov 2026).
  final bool deals;

  String get _name => dealSaidName(otherName);

  /// The title a band names for [advertId]'s advert: [title], unless the card's header already names that advert.
  String _titleOf(String advertId, String title) => header != null && advertId == aboutAdvertId ? '' : title;

  @override
  Widget build(BuildContext context) {
    return BlocConsumer<DealCubit, DealStripState>(
      bloc: cubit,
      listenWhen: (DealStripState a, DealStripState b) => b.errors != a.errors && b.error != null,
      listener: (BuildContext context, DealStripState s) =>
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(s.error!))),
      builder: (BuildContext context, DealStripState s) {
        final List<DealBand> bands = hidden || !deals ? const <DealBand>[] : dealBandsOf(s.data);
        final bool saidByBand = agreed && bands.any((DealBand b) => b.kind == DealBandKind.confirmed);
        final String? line = hidden || saidByBand ? null : closedLine;
        // THE WAIT, AND WHAT BECAME OF IT, ARE NEVER LEFT UNSAID: while the keyboard hides the bands, the publisher's open proposal is one
        // quiet line, so the person who is typing still reads that the person named has not answered (pathwalk F33), and the answer
        // when it comes (the refusal, the closing: the band's own words), where a wait that simply went said nothing (review of 0520, M1).
        // Only that: no button, nothing else; a deal with nothing to say (the question not yet asked, a withdrawn or voided one) is none.
        final DealBand? quiet = hidden && keyboardUp && deals ? _quietBandOf(s.data) : null;
        if (bands.isEmpty && header == null && line == null && quiet == null) return const SizedBox.shrink();
        return _Card(
          header: header,
          note: line == null ? null : _ClosedLine(text: line, agreed: agreed),
          deal: bands.isEmpty
              ? (quiet == null ? null : _quietLine(quiet))
              : Column(
                  key: const ValueKey<String>('dealStrip'),
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    for (int i = 0; i < bands.length; i++) ...<Widget>[
                      if (i > 0) const _Rule(),
                      _band(context, bands[i], s.busy),
                    ],
                  ],
                ),
        );
      },
    );
  }

  /// The one band of [data] that a quiet line can say: the PUBLISHER's wait, closing or refusal (the person who answered knows what
  /// they answered). The question put to the person named ([DealBandKind.answer]) is asked in a dialog of its own and the ads to
  /// propose make a button, so neither is a line.
  DealBand? _quietBandOf(ThreadDeal? data) {
    for (final DealBand b in dealBandsOf(data)) {
      final bool says = b.kind == DealBandKind.waiting || b.kind == DealBandKind.confirmed || b.kind == DealBandKind.declined;
      if (says && b.deal?.mine == DealSide.owner) return b;
    }
    return null;
  }

  /// [band] as one line: its words, its icon and its ink, and no button.
  Widget _quietLine(DealBand band) {
    final Deal deal = band.deal!;
    final String title = _dealTitle(deal);
    switch (band.kind) {
      case DealBandKind.waiting:
        return _QuietLine(
            lineKey: 'dealWaitingLine',
            icon: Icons.hourglass_top_rounded,
            color: AppTheme.accent,
            text: dealWaitingOf(deal, _name, title));
      case DealBandKind.confirmed:
        return _QuietLine(
            lineKey: 'dealQuietLine-confirmed',
            icon: Icons.task_alt_outlined,
            color: _confirmedInk,
            text: dealConfirmedOwnerOf(deal, _name, title));
      case DealBandKind.declined:
        return _QuietLine(
            lineKey: 'dealQuietLine-declined',
            icon: Icons.highlight_off_outlined,
            color: _declinedInk,
            text: dealDeclinedOf(deal, _name, title));
      case DealBandKind.propose:
      case DealBandKind.answer:
        return const SizedBox.shrink();
    }
  }

  Widget _band(BuildContext context, DealBand band, bool busy) {
    switch (band.kind) {
      case DealBandKind.propose:
        final List<DealCandidate> ads = band.candidates;
        return _ProposeBand(
          name: _name,
          candidates: ads,
          title: ads.length == 1 ? _titleOf(ads.single.advertId, ads.single.title) : '',
          busy: busy,
          onPressed: () async {
            // LET GO OF THE COMPOSER BEFORE THE DIALOG: closing a dialog hands the focus back to the field that held it, and its keyboard
            // rises again, over the band that now says «بانتظار تأكيد …», which the room draws no part of while the keyboard is up
            // (pathwalk F33: «the agreement banner disappears and nothing says …»). Unfocusing the field itself is what stops it.
            FocusManager.instance.primaryFocus?.unfocus();
            final DealProposal? said = await showDealProposeDialog(context, name: _name, candidates: band.candidates);
            if (said != null) await cubit.propose(said.pick, quantity: said.quantity);
          },
        );
      case DealBandKind.waiting:
        return _WaitingBand(text: dealWaitingOf(band.deal!, _name, _dealTitle(band.deal!)), busy: busy, onWithdraw: cubit.withdraw);
      case DealBandKind.answer:
        final ({String question, String? ad, String? note}) asked = dealAnswerOf(band.deal!, _name, _dealTitle(band.deal!));
        return _AnswerBand(
          question: asked.question,
          ad: asked.ad,
          note: asked.note,
          yes: dealYesOf(band.deal!),
          busy: busy,
          onYes: () => cubit.answer(true),
          onNo: () => cubit.answer(false),
        );
      case DealBandKind.confirmed:
        return _ConfirmedBand(
          deal: band.deal!,
          title: _dealTitle(band.deal!),
          name: _name,
          busy: busy,
          onRate: () async {
            // The deal this sheet is opened for: by the time it is sent the strip can show another (the publisher confirms
            // another ad, a read comes back), and the rating goes to this deal or to none (DealCubit.rate).
            final String dealId = band.deal!.id;
            bool taken = false;
            // Sent from the box, which keeps the stars and the words until the rating is taken (the ratings audit, 16 Nov
            // 2026): a send that failed while the deal is still this person's to rate is said in the box, for another try;
            // one the deal no longer offers closes it, and the strip says why, as it says every refusal.
            Future<String?>? out;
            await showDealReviewSheet(context, name: _name, onSend: (DealReviewDraft d) => out = () async {
                  final ({bool done, String? retry}) sent = await cubit.rateFromBox(dealId, d.rate, d.body);
                  taken = sent.done;
                  return sent.retry;
                }());
            // What the send did, however the box closed (a box swiped away while its send was out still ends in its answer).
            if (out != null) await out;
            if (taken && context.mounted) {
              ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text(kDealRateThanks)));
            }
          },
        );
      case DealBandKind.declined:
        return _ResultBand(
          kind: band.kind,
          icon: Icons.highlight_off_outlined,
          color: _declinedInk,
          text: dealDeclinedOf(band.deal!, _name, _dealTitle(band.deal!)),
        );
    }
  }

  String _dealTitle(Deal deal) => _titleOf(deal.advertId, deal.advertTitle);
}

// The deal's greens and red are the notification tiles' (a yes, a no), so the strip and the inbox row say it in one colour.
const Color _confirmedInk = Color(0xFF2F8F5B);
const Color _declinedInk = Color(0xFFB3402B);

/// ONE card on the white page, under the room's header and above the messages: what the conversation is about, then each band
/// of the deal, a hairline between rows. It replaces a band under the header plus a card per band, which stacked two boxes, and
/// with two bands three, before the first message.
class _Card extends StatelessWidget {
  const _Card({this.header, this.note, this.deal});

  final Widget? header;

  /// What became of the advert ([_ClosedLine]), between the header and the deal.
  final Widget? note;
  final Widget? deal;

  @override
  Widget build(BuildContext context) {
    final BorderRadius round = BorderRadius.circular(14.r);
    final List<Widget> rows = <Widget>[if (header != null) header!, if (note != null) note!, if (deal != null) deal!];
    return Container(
      key: const ValueKey<String>('chatTopCard'),
      width: double.infinity,
      margin: EdgeInsets.fromLTRB(10.w, 6.h, 10.w, 2.h),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: round,
        border: Border.all(color: AppTheme.accent.withValues(alpha: 0.22)),
        boxShadow: <BoxShadow>[BoxShadow(color: Colors.black.withValues(alpha: 0.06), blurRadius: 10.r, offset: Offset(0, 2.h))],
      ),
      // The header's wash and its tap's ripple stay inside the card's corners.
      child: ClipRRect(
        borderRadius: round,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            for (int i = 0; i < rows.length; i++) ...<Widget>[
              if (i > 0) const _Rule(),
              rows[i],
            ],
          ],
        ),
      ),
    );
  }
}

/// What became of the advert the conversation is about (0447): a row of the card. Closed reads in the quiet ink, with a lock;
/// the two who agreed read in the confirmed deal's green.
class _ClosedLine extends StatelessWidget {
  const _ClosedLine({required this.text, required this.agreed});

  final String text;
  final bool agreed;

  @override
  Widget build(BuildContext context) {
    final Color ink = agreed ? _confirmedInk : AppTheme.textSecondary;
    return Padding(
      key: const ValueKey<String>('chatClosedLine'),
      padding: EdgeInsets.fromLTRB(12.w, 10.h, 12.w, 10.h),
      child: Row(
        children: <Widget>[
          Icon(agreed ? Icons.task_alt_outlined : Icons.lock_outline, size: _icon, color: ink),
          SizedBox(width: _gap),
          Expanded(
            child: Text(text, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.w600, color: ink, height: 1.35)),
          ),
        ],
      ),
    );
  }
}

/// The hairline between the card's rows.
class _Rule extends StatelessWidget {
  const _Rule();

  @override
  Widget build(BuildContext context) => Divider(height: 1, thickness: 1, color: AppTheme.accent.withValues(alpha: 0.14));
}

/// One band of the deal: a row of the card.
class _Section extends StatelessWidget {
  const _Section({required this.bandKey, required this.child});

  final String bandKey;
  final Widget child;

  @override
  Widget build(BuildContext context) =>
      Padding(key: ValueKey<String>('dealBand-$bandKey'), padding: EdgeInsets.fromLTRB(12.w, 10.h, 12.w, 10.h), child: child);
}

/// A band's icon, and the gap after it: a band's later lines start where its words do ([_indent]).
double get _icon => 19.r;
double get _gap => 8.w;
double get _indent => _icon + _gap;

TextStyle get _titleStyle => TextStyle(fontSize: 13.5.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary, height: 1.35);
TextStyle get _adStyle => TextStyle(fontSize: 12.r, fontWeight: FontWeight.w600, color: AppTheme.accent, height: 1.35);
TextStyle get _noteStyle => TextStyle(fontSize: 11.5.r, color: AppTheme.textSecondary, height: 1.4);

/// A button's words in the theme's own label face, as the words beside it are: a bare TextStyle here drops the theme's family,
/// so a label was drawn in the engine's default face (a box per letter in a test's render).
TextStyle _label(BuildContext context) =>
    (Theme.of(context).textTheme.labelLarge ?? const TextStyle()).copyWith(fontSize: 13.r, fontWeight: FontWeight.bold);

ButtonStyle _primary(BuildContext context) => ElevatedButton.styleFrom(
      backgroundColor: AppTheme.accent,
      foregroundColor: Colors.white,
      elevation: 0,
      minimumSize: Size(0, 34.h),
      padding: EdgeInsets.symmetric(horizontal: 14.w),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
      textStyle: _label(context),
    );

ButtonStyle _secondary(BuildContext context) => OutlinedButton.styleFrom(
      foregroundColor: AppTheme.accent,
      minimumSize: Size(0, 34.h),
      padding: EdgeInsets.symmetric(horizontal: 14.w),
      side: BorderSide(color: AppTheme.accent.withValues(alpha: 0.5)),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
      textStyle: _label(context),
    );

class _ProposeBand extends StatelessWidget {
  const _ProposeBand({required this.name, required this.candidates, required this.title, required this.busy, required this.onPressed});

  final String name;
  final List<DealCandidate> candidates;

  /// The one ad's title, or '' (several ads, or the card's header names it already).
  final String title;
  final bool busy;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return _Section(
      bandKey: 'propose',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.handshake_outlined, size: _icon, color: AppTheme.accent),
              SizedBox(width: _gap),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(dealProposeTitle(name), maxLines: 2, overflow: TextOverflow.ellipsis, style: _titleStyle),
                    if (title.isNotEmpty) Text('«$title»', maxLines: 1, overflow: TextOverflow.ellipsis, style: _adStyle),
                    if (candidates.length > 1) Text(dealSeveralAds(candidates.length), style: _adStyle),
                  ],
                ),
              ),
              SizedBox(width: 8.w),
              ElevatedButton(
                key: const ValueKey<String>('dealPropose'),
                style: _primary(context),
                onPressed: busy ? null : onPressed,
                child: const Text(kDealProposeButton),
              ),
            ],
          ),
          Padding(
            padding: EdgeInsetsDirectional.only(start: _indent, top: 2.h),
            child: Text(dealProposeSubtitleOf(candidates), style: _noteStyle),
          ),
        ],
      ),
    );
  }
}

/// A band's words in ONE line, for while the keyboard is up ([DealStrip.keyboardUp]): the wait, the closing or the refusal, as the
/// band says them, with the band's ink on its icon and no button. The wait keeps its own key (`dealWaitingLine`).
class _QuietLine extends StatelessWidget {
  const _QuietLine({required this.lineKey, required this.icon, required this.color, required this.text});

  final String lineKey;
  final IconData icon;
  final Color color;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      key: ValueKey<String>(lineKey),
      padding: EdgeInsets.fromLTRB(12.w, 6.h, 12.w, 6.h),
      child: Row(
        children: <Widget>[
          Icon(icon, size: 14.r, color: color),
          SizedBox(width: 6.w),
          Expanded(child: Text(text, maxLines: 1, overflow: TextOverflow.ellipsis, style: _noteStyle)),
        ],
      ),
    );
  }
}

class _WaitingBand extends StatelessWidget {
  const _WaitingBand({required this.text, required this.busy, required this.onWithdraw});

  /// «بانتظار تأكيد …» ([dealWaitingOf]).
  final String text;
  final bool busy;
  final Future<bool> Function() onWithdraw;

  @override
  Widget build(BuildContext context) {
    return _Section(
      bandKey: 'waiting',
      child: Row(
        children: <Widget>[
          Icon(Icons.hourglass_top_rounded, size: _icon, color: AppTheme.accent),
          SizedBox(width: _gap),
          Expanded(child: Text(text, maxLines: 3, overflow: TextOverflow.ellipsis, style: _titleStyle)),
          SizedBox(width: 8.w),
          OutlinedButton(
            key: const ValueKey<String>('dealWithdraw'),
            style: _secondary(context),
            onPressed: busy ? null : () => onWithdraw(),
            child: const Text(kDealWithdraw),
          ),
        ],
      ),
    );
  }
}

class _AnswerBand extends StatelessWidget {
  const _AnswerBand(
      {required this.question, required this.ad, this.note, required this.yes, required this.busy, required this.onYes, required this.onNo});

  /// The question ([dealAnswerOf]), the ad's line under it or none, a wish's line on what the yes does or none, and the yes
  /// ([dealYesOf]).
  final String question;
  final String? ad;
  final String? note;
  final String yes;
  final bool busy;
  final Future<bool> Function() onYes;
  final Future<bool> Function() onNo;

  @override
  Widget build(BuildContext context) {
    return _Section(
      bandKey: 'answer',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.handshake_outlined, size: _icon, color: AppTheme.accent),
              SizedBox(width: _gap),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(question, style: _titleStyle),
                    if (ad != null) Text(ad!, maxLines: 1, overflow: TextOverflow.ellipsis, style: _adStyle),
                    if (note != null) Text(note!, key: const ValueKey<String>('dealWishNote'), style: _adStyle),
                  ],
                ),
              ),
            ],
          ),
          SizedBox(height: 6.h),
          Row(
            children: <Widget>[
              Expanded(
                flex: 3,
                child: ElevatedButton(
                  key: const ValueKey<String>('dealYes'),
                  style: _primary(context),
                  onPressed: busy ? null : () => onYes(),
                  child: Text(yes),
                ),
              ),
              SizedBox(width: 8.w),
              Expanded(
                flex: 1,
                child: OutlinedButton(
                  key: const ValueKey<String>('dealNo'),
                  style: _secondary(context),
                  onPressed: busy ? null : () => onNo(),
                  child: const Text(kDealNo),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// «تم الاتفاق»: what the deal came to, and under it (S-B) the question to the person who took the property, or the rating.
class _ConfirmedBand extends StatelessWidget {
  const _ConfirmedBand({required this.deal, required this.title, required this.name, required this.busy, required this.onRate});

  final Deal deal;

  /// The ad's title as the line names it: '' when the card's header names it already.
  final String title;
  final String name;
  final bool busy;
  final Future<void> Function() onRate;

  @override
  Widget build(BuildContext context) {
    final bool owner = deal.mine == DealSide.owner;
    final DealNote note = dealNoteOf(deal);
    final DealReview? review = deal.review;
    return _Section(
      bandKey: 'confirmed',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.task_alt_outlined, size: _icon, color: _confirmedInk),
              SizedBox(width: _gap),
              Expanded(
                child: Text(
                  owner ? dealConfirmedOwnerOf(deal, name, title) : dealConfirmedTakerOf(deal, title),
                  // Today's closing ends with the ad, so two lines cut nothing but the ad's name; a part's says what is left AFTER
                  // the ad, and is drawn whole (an 80-letter title at a large text size takes it past three lines).
                  // (An ellipsis with no line cap would still cut it: the engine ellipsizes the first line.)
                  maxLines: dealConfirmedCanBeCut(deal) ? 2 : null,
                  overflow: dealConfirmedCanBeCut(deal) ? TextOverflow.ellipsis : null,
                  style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.w600, color: _confirmedInk, height: 1.35),
                ),
              ),
            ],
          ),
          if (note == DealNote.rate) ...<Widget>[
            SizedBox(height: 8.h),
            Row(
              key: const ValueKey<String>('dealRatePrompt'),
              children: <Widget>[
                Icon(Icons.star_rounded, size: _icon, color: kStarGold),
                SizedBox(width: _gap),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(dealRateTitle(name), maxLines: 1, overflow: TextOverflow.ellipsis, style: _titleStyle),
                      Text(kDealRateNote, style: _noteStyle),
                    ],
                  ),
                ),
                SizedBox(width: 8.w),
                ElevatedButton(
                  key: const ValueKey<String>('dealRate'),
                  style: _primary(context),
                  onPressed: busy ? null : () => onRate(),
                  child: const Text(kDealRateButton),
                ),
              ],
            ),
          ],
          if (note == DealNote.rated && review != null) ...<Widget>[
            SizedBox(height: 6.h),
            Padding(
              key: const ValueKey<String>('dealRated'),
              padding: EdgeInsetsDirectional.only(start: _indent),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Row(
                    children: <Widget>[
                      Flexible(
                        child: Text(dealRatedLineOf(deal, name), maxLines: 1, overflow: TextOverflow.ellipsis, style: _titleStyle),
                      ),
                      SizedBox(width: 8.w),
                      ReviewStars(rating: review.rate, size: 15.r),
                      SizedBox(width: 4.w),
                      Text(_scoreText(review.rate), style: _adStyle),
                    ],
                  ),
                  if (review.body.isNotEmpty) ...<Widget>[
                    SizedBox(height: 2.h),
                    Text(review.body, maxLines: 3, overflow: TextOverflow.ellipsis, style: _noteStyle),
                  ],
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// One decimal always, as a project's tile writes it: 4.0 for a whole score, 4.5 for a half.
String _scoreText(double rate) => rate.toStringAsFixed(1);

class _ResultBand extends StatelessWidget {
  const _ResultBand({required this.kind, required this.icon, required this.color, required this.text});

  final DealBandKind kind;
  final IconData icon;
  final Color color;
  final String text;

  @override
  Widget build(BuildContext context) {
    return _Section(
      bandKey: kind.name,
      child: Row(
        children: <Widget>[
          Icon(icon, size: _icon, color: color),
          SizedBox(width: _gap),
          Expanded(
            child: Text(
              text,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.w600, color: color, height: 1.35),
            ),
          ),
        ],
      ),
    );
  }
}

/// What the publisher confirmed in the dialog: the ad picked and, for a good taken in parts, how much the person named took, in the
/// good's unit (goods PT2a). [quantity] is null for an ad that takes no amount: a property, a good taken whole.
typedef DealProposal = ({DealCandidate pick, num? quantity});

/// Whether the dialog asks how much of [ad] was taken (goods PT2a, partial plan §3.1): a good taken in parts whose server says what is
/// free of it and what it has now, with some of it free. Anything else (a property, a good taken whole, a server before goods PT2a that
/// sends no stock) is asked as before, word for word.
bool dealAsksHowMuch(DealCandidate ad) =>
    ad.thing == DealThing.good && !ad.wholeOnly && (ad.free ?? 0) > 0 && (ad.quantity ?? 0) > 0;

/// «تأكيد أخذ العقار» (or «السلعة»): the publisher confirms before the person named is asked. With several ads this person contacted, the
/// publisher says which one first; for a good taken in parts, how much of it was taken. Answers what was confirmed, or null for «رجوع»
/// (and for tapping outside).
Future<DealProposal?> showDealProposeDialog(
  BuildContext context, {
  required String name,
  required List<DealCandidate> candidates,
}) {
  assert(candidates.isNotEmpty, 'a proposal is made for an ad');
  return showDialog<DealProposal>(
    context: context,
    builder: (BuildContext ctx) => _ProposeDialog(name: name, candidates: candidates),
  );
}

class _ProposeDialog extends StatefulWidget {
  const _ProposeDialog({required this.name, required this.candidates});

  final String name;
  final List<DealCandidate> candidates;

  @override
  State<_ProposeDialog> createState() => _ProposeDialogState();
}

class _ProposeDialogState extends State<_ProposeDialog> {
  /// The newest contact first, as the server sends them, so the likeliest ad is already chosen.
  int _picked = 0;

  /// A good taken in parts: «جزء منها» chosen, so the amount is what the box says (else all that is free).
  bool _part = false;

  final TextEditingController _amount = TextEditingController();

  /// The box's sentence, set by «تأكيد» while the box cannot be sent, and cleared when its text changes (the form's B7 rule).
  String? _mark;

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  DealCandidate get _ad => widget.candidates[_picked];

  String _count(DealCandidate ad, num n, ArCase grammaticalCase) =>
      listingCountTogether(n, ad.unitKey, ad.unitRaw, grammaticalCase: grammaticalCase);

  /// A counted unit takes a whole number; a measured one, or a unit the list does not know, three places (the propose door's rule).
  NumberBoxKind _kind(DealCandidate ad) => ad.decimals == 0 ? NumberBoxKind.whole : NumberBoxKind.measure;

  /// What the box says about its text, or null when it holds an amount that can be sent: the form's own reader ([readFormNumber]), so the
  /// dialog and the goods form cannot disagree about «4,5», «1.2.3» or «2.500». A fourth decimal never reaches here: the box refuses it.
  String? _amountProblem(DealCandidate ad) {
    final NumberBoxKind kind = _kind(ad);
    final FormNumberReading r = readFormNumber(_amount.text, kind);
    final NumberTextProblem? problem = r.problem;
    if (problem == NumberTextProblem.fraction) return kDealAmountWhole;
    if (problem != null) return numberBoxSentence(problem, kind) ?? kDealAmountEmpty;
    // No reading at all: an empty box (or a lone point) says what to write.
    final num? value = r.value;
    if (value == null) return kDealAmountEmpty;
    if (value <= 0) return kDealAmountZero;
    if (value > ad.free!) return dealAmountAboveFree(_count(ad, ad.free!, ArCase.nom));
    return null;
  }

  /// The amount «تأكيد» would send for [ad] now: all that is free, or the box's when it can be sent; null while it cannot.
  num? _amountNow(DealCandidate ad) {
    if (!_part) return ad.free;
    return _amountProblem(ad) == null ? readFormNumber(_amount.text, _kind(ad)).value : null;
  }

  /// A new pick starts again from all that is free, with an empty box. (Its mark needs no clearing: the box is drawn only after
  /// «جزء منها», whose tap clears it.)
  void _pick(int index) => setState(() {
        _picked = index;
        _part = false;
        _amount.clear();
      });

  void _confirm() {
    final DealCandidate ad = _ad;
    if (!dealAsksHowMuch(ad)) {
      Navigator.of(context).pop((pick: ad, quantity: null));
      return;
    }
    final String? problem = _part ? _amountProblem(ad) : null;
    if (problem != null) {
      setState(() => _mark = problem);
      return;
    }
    Navigator.of(context).pop((pick: ad, quantity: _amountNow(ad)));
  }

  @override
  Widget build(BuildContext context) {
    final List<DealCandidate> ads = widget.candidates;
    final DealCandidate ad = _ad;
    final bool asks = dealAsksHowMuch(ad);
    return AlertDialog(
      key: const ValueKey<String>('dealDialog'),
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20.r)),
      title: Text(
        dealDialogTitle(ad.thing, rent: ad.rent, wish: ad.wish),
        textAlign: TextAlign.start,
        style: MyStyles.textMedium.copyWith(color: MyStyles.c2, fontSize: 16.r),
      ),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            // The question names the ad itself; an ad asked as before is named on a line of its own.
            if (ads.length == 1 && !asks && ad.title.isNotEmpty) ...<Widget>[
              Text('«${ad.title}»', style: _adStyle.copyWith(fontSize: 13.r)),
              SizedBox(height: 8.h),
            ],
            if (ads.length > 1) ...<Widget>[
              Text(kDealDialogPick, style: _titleStyle.copyWith(fontSize: 13.r)),
              SizedBox(height: 4.h),
              for (int i = 0; i < ads.length; i++) _choice(i, ads[i]),
              SizedBox(height: 8.h),
            ],
            if (asks) ..._howMuch(ad) else _body(dealDialogBody(widget.name, rent: ad.rent, wish: ad.wish)),
          ],
        ),
      ),
      actionsAlignment: MainAxisAlignment.spaceBetween,
      actions: <Widget>[
        ElevatedButton(
          key: const ValueKey<String>('dealDialogConfirm'),
          style: ElevatedButton.styleFrom(
            backgroundColor: MyStyles.c2,
            foregroundColor: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
          ),
          onPressed: _confirm,
          child: Text(kDealDialogConfirm, style: MyStyles.textsmall.copyWith(fontSize: 13.r)),
        ),
        OutlinedButton(
          key: const ValueKey<String>('dealDialogBack'),
          style: OutlinedButton.styleFrom(
            foregroundColor: MyStyles.c2,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
          ),
          onPressed: () => Navigator.of(context).pop(),
          child: Text(kDealDialogBack, style: MyStyles.textsmall.copyWith(fontSize: 13.r, color: MyStyles.c2)),
        ),
      ],
    );
  }

  Widget _body(String text, {Key key = const ValueKey<String>('dealDialogBody')}) => Text(
        text,
        key: key,
        style: MyStyles.textsmall.copyWith(color: Colors.black87, fontSize: 13.r),
      );

  /// How much of a good taken in parts was taken (partial plan §3.1): all that is free, or a part the box says; then what the yes does,
  /// for an amount that can be sent (none is said for a box not yet readable: its grey line says the rest stays on offer).
  List<Widget> _howMuch(DealCandidate ad) {
    final double free = ad.free!, stock = ad.quantity!;
    final num? amount = _amountNow(ad);
    final bool closes = amount != null && amount >= stock;
    final String? note = amount == null || closes
        ? null
        : ad.priceIsText
            ? kDealDialogPriceIsText
            : ad.priceClears
                ? kDealDialogPriceClears
                : null;
    return <Widget>[
      Text(
        dealDialogHowMuch(widget.name, ad.title.isEmpty ? 'إعلان بلا عنوان' : ad.title),
        key: const ValueKey<String>('dealDialogHowMuch'),
        style: _titleStyle.copyWith(fontSize: 13.r),
      ),
      SizedBox(height: 4.h),
      _amountChoice(false, dealDialogAll(_count(ad, free, ArCase.nom), reserved: free < stock)),
      _amountChoice(true, kDealDialogPart),
      if (_part) _amountBox(ad, free),
      if (amount != null) ...<Widget>[
        SizedBox(height: 8.h),
        _body(closes
            ? dealDialogBody(widget.name, rent: ad.rent, wish: ad.wish)
            : dealDialogPartBody(widget.name, _count(ad, stock - amount, ArCase.nom), _count(ad, amount, ArCase.acc))),
      ],
      if (note != null) ...<Widget>[
        SizedBox(height: 6.h),
        Text(note, key: const ValueKey<String>('dealDialogPriceNote'), style: _noteStyle),
      ],
    ];
  }

  Widget _amountChoice(bool part, String text) {
    final bool on = _part == part;
    return Semantics(
      inMutuallyExclusiveGroup: true,
      selected: on,
      child: InkWell(
        key: ValueKey<String>(part ? 'dealDialogAmountPart' : 'dealDialogAmountAll'),
        borderRadius: BorderRadius.circular(8.r),
        onTap: () => setState(() {
          _part = part;
          _mark = null;
        }),
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: 6.h),
          child: Row(
            children: <Widget>[
              Icon(on ? Icons.radio_button_checked : Icons.radio_button_off, size: 20.r, color: on ? MyStyles.c2 : Colors.black38),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(
                  text,
                  style: TextStyle(fontSize: 13.r, color: AppTheme.textPrimary, fontWeight: on ? FontWeight.bold : FontWeight.normal),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// The amount box: the goods form's number box (its formatter, its reader, its red frame with the sentence under it), the unit as its
  /// pill, the keyboard the unit takes, and what is free said under it.
  Widget _amountBox(DealCandidate ad, double free) {
    final String key = (ad.unitKey ?? '').trim();
    final String pill = key.isNotEmpty ? listingUnitPill(key) : (ad.unitRaw ?? '').trim();
    final bool whole = _kind(ad) == NumberBoxKind.whole;
    return Padding(
      padding: EdgeInsets.only(top: 6.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(kDealDialogAmountLabel, style: _titleStyle.copyWith(fontSize: 12.5.r)),
          SizedBox(height: 4.h),
          MarkedFrame(
            message: _mark,
            errorKey: const ValueKey<String>('dealDialogAmountError'),
            child: CustomField(
              key: const ValueKey<String>('dealDialogAmount'),
              width: double.infinity,
              height: 48.h,
              questionBorder: true,
              controller: _amount,
              pill: pill.isEmpty ? null : pill,
              wholeText: widestLegalNumberText(places: whole ? 0 : 3, max: free.ceil()),
              keyType: TextInputType.numberWithOptions(decimal: !whole),
              inputFormatters: <TextInputFormatter>[FormNumberFormatter(places: 3, maxLength: 15, keepsMarks: true)],
              textDirection: TextDirection.ltr,
              textAlign: TextAlign.left,
              hint: '',
              onChanged: (String _) => setState(() => _mark = null),
              onTap: () {},
            ),
          ),
          SizedBox(height: 4.h),
          Text(dealDialogAmountHint(_count(ad, free, ArCase.nom)), key: const ValueKey<String>('dealDialogAmountHint'), style: _noteStyle),
        ],
      ),
    );
  }

  Widget _choice(int index, DealCandidate ad) {
    final bool on = index == _picked;
    return Semantics(
      inMutuallyExclusiveGroup: true,
      selected: on,
      child: InkWell(
        key: ValueKey<String>('dealDialogPick-$index'),
        borderRadius: BorderRadius.circular(8.r),
        onTap: () => _pick(index),
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: 6.h),
          child: Row(
            children: <Widget>[
              Icon(on ? Icons.radio_button_checked : Icons.radio_button_off, size: 20.r, color: on ? MyStyles.c2 : Colors.black38),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(
                  ad.title.isEmpty ? 'إعلان بلا عنوان' : ad.title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 13.r, color: AppTheme.textPrimary, fontWeight: on ? FontWeight.bold : FontWeight.normal),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The proposals this app has asked about in a dialog (E6), by id: each is asked ONCE in a run of the app, whichever room shows
/// it, so «لاحقًا» is not undone by the next read, the next push or the room opened again. The band in the top card asks for as
/// long as the proposal waits.
class DealQuestionsAsked {
  DealQuestionsAsked._();

  static final Set<String> _ids = <String>{};

  /// True the first time the proposal [id] is offered, which records it; false ever after.
  static bool first(String id) => _ids.add(id);

  @visibleForTesting
  static void forget() => _ids.clear();
}

/// E6 (the owner, 13 Nov 2026, first-hand: «the notfication should update the chat and show the dialog»): the person named is
/// ASKED in a dialog the question the band asks, in the same words, with the same two answers through the same cubit, and
/// «لاحقًا», which leaves the question to the band. The dialog carries the proposal it was opened for: an answer goes to that
/// proposal only ([DealCubit.answer]'s `dealId`), and the dialog closes itself once that proposal stops waiting on this person
/// (answered here or elsewhere, withdrawn, voided).
Future<void> showDealAnswerDialog(BuildContext context, {required DealCubit cubit, required Deal deal, required String name}) =>
    showDialog<void>(
      context: context,
      builder: (BuildContext _) => _AnswerDialog(cubit: cubit, deal: deal, name: dealSaidName(name)),
    );

class _AnswerDialog extends StatefulWidget {
  const _AnswerDialog({required this.cubit, required this.deal, required this.name});

  final DealCubit cubit;
  final Deal deal;
  final String name;

  @override
  State<_AnswerDialog> createState() => _AnswerDialogState();
}

class _AnswerDialogState extends State<_AnswerDialog> {
  /// Closed once: two reads landing after the proposal left would otherwise pop the room under the dialog too.
  bool _closed = false;

  /// Whether [s] still has [_AnswerDialog.deal] waiting on this person.
  bool _waits(DealStripState s) {
    final Deal? now = s.data?.deal;
    return now != null && now.id == widget.deal.id && now.phase == DealPhase.proposed && now.mine == DealSide.taker;
  }

  void _close() {
    if (_closed || !mounted) return;
    _closed = true;
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    // The dialog is over the room, and names the ad whatever the card's header says.
    final ({String question, String? ad, String? note}) asked = dealAnswerOf(widget.deal, widget.name, widget.deal.advertTitle);
    return BlocConsumer<DealCubit, DealStripState>(
      bloc: widget.cubit,
      listenWhen: (_, DealStripState s) => !_waits(s),
      listener: (_, __) => _close(),
      builder: (BuildContext context, DealStripState s) => AlertDialog(
        key: const ValueKey<String>('dealAnswerDialog'),
        icon: Icon(Icons.handshake_outlined, color: AppTheme.accent),
        title: Text(asked.question, textAlign: TextAlign.center),
        content: asked.ad == null && asked.note == null
            ? null
            : Column(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  if (asked.ad != null) Text(asked.ad!, textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis),
                  if (asked.note != null) ...<Widget>[
                    if (asked.ad != null) SizedBox(height: 6.h),
                    Text(asked.note!, key: const ValueKey<String>('dealAnswerWishNote'), textAlign: TextAlign.center),
                  ],
                ],
              ),
        actionsAlignment: MainAxisAlignment.center,
        actions: <Widget>[
          ElevatedButton(
            key: const ValueKey<String>('dealAnswerYes'),
            style: _primary(context),
            onPressed: s.busy ? null : () => widget.cubit.answer(true, dealId: widget.deal.id),
            child: Text(dealYesOf(widget.deal)),
          ),
          OutlinedButton(
            key: const ValueKey<String>('dealAnswerNo'),
            style: _secondary(context),
            onPressed: s.busy ? null : () => widget.cubit.answer(false, dealId: widget.deal.id),
            child: const Text(kDealNo),
          ),
          TextButton(
            key: const ValueKey<String>('dealAnswerLater'),
            onPressed: _close,
            child: const Text(kDealLater),
          ),
        ],
      ),
    );
  }
}
