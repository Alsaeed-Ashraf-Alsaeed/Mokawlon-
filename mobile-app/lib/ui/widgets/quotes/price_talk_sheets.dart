// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A price talk's sheets (the owner, 18 Nov 2026, first-hand: «when the user suggest another price they have to attach a message
// with it and the contractor can 1-accept 2-reject 3-or send another price to the user with a message that the user can accept
// reject or modify with a message too … and so on till one agrees»; on the milestones: «they should see modify the milestones
// prices so they edit then accept»). The server's rules (0489, 0512) are asked here first, in its units:
//   «سعر جديد» — a price above zero, not the one on the table, and a message that is not blank, at most 280 CODE POINTS; on the
//                contractor's offer, the milestones and the parts re-split to add up to it (`_AmountsSheet`: the amounts only,
//                by key and by place, never a name or a date: a round moves none of them). No days: a round is about the price;
//   «قبول السعر» — an optional message, at most 280 code points; for the contractor whose milestones (or, in «سعر بالبنود», whose
//                parts) do not add up to the price they accept, the same amounts sheet, accepted with them in one write;
//   «رفض السعر» — an optional reason, at most 280 code points.
// Each sheet files its round through the cubit, says a refusal inside itself and stays open, and pops `true` once filed. Every
// sheet hands the door the rounds its page had read WHEN IT OPENED (`seenRounds`, 0512): a talk that moved under the sheet is
// `talk_moved`, never a price filed over a counter nobody read.
//
// Before a «سعر جديد» goes, a confirm says the amount in words (the plan's LD-2: a mistyped zero is harder to miss in a sentence)
// and, past half the current price, says so; a price that already crosses the other side's waits is offered as an acceptance
// (§13.1 item 3). Nothing is taken back after it is sent.
//
// Every amount is typed as the offer's own sheet types it: any digits the keyboard sends (١٢٣ too), grouped as typed (§14.10).
// A re-split milestone keeps its name and its end date, shown beside its amount: a round moves only the amounts (§14.4; the
// door keeps each end date by its key, and refuses a dated offer's milestones sent undated, `stages_undated`).
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/amount_box_text.dart';
import '../../../data/api/offer_edits.dart' show StageAmount;
import '../../../data/api/quote_failure.dart';
import '../../../data/models/offer_change_model.dart';
import '../../../data/arabic_amount_words.dart';
import '../../../data/form_number_text.dart' show NumberBoxKind;
import '../../../data/models/asked_service_model.dart';
import '../../../data/models/service_application_model.dart';
import '../../../data/text_cut.dart' show codePointCount;
import '../../../logic/users_cubit/user_cubit.dart';
import '../../../styles/my_style.dart';
import '../home/home_dialogs.dart' show showConfirmDialog;
import '../home/profile_section.dart';
import '../../../data/money_format.dart' show formatAmount, formatRiyals;
import 'offer_door_run.dart';
import 'offer_standing.dart';
import 'quote_form.dart'
    show breakdownDisagrees, breakdownMismatchText, kBreakdownEdit, kBreakdownMismatchTitle, kBreakdownSendAnyway, quoteAmountOpenText, quoteAmountText;
import 'quote_message_limit.dart' show quoteMessageLength;
import 'quote_terms.dart' show riyadhToday, stageEndLabel;
import 'riyal_amount_box.dart' show RiyalAmountFormatter;

const String kNewPriceTitle = 'سعر جديد';
const String kNewPriceSend = 'إرسال السعر';
const String kNewPriceField = 'السعر الجديد';
const String kNewPriceMessageField = 'رسالتك';
const String kAcceptMessageField = 'رسالتك (اختيارية)';
const String kWaitingCustomerPriceLabel = 'سعر العميل المقترح';
const String kMessageRequiredLine = 'اكتب رسالة مع السعر';
const String kMessageTooLongLine = 'الرسالة أطول من 280 حرفًا';
const String kStagesMustMatchLine = 'عدّل مبالغ المراحل لتساوي السعر الجديد';
const String kStagesMustMatchAcceptedLine = 'عدّل مبالغ المراحل لتساوي السعر المقبول';
const String kPartsMustMatchLine = 'عدّل مبالغ البنود لتساوي السعر';
const String kPartsLine = 'مبالغ البنود';
const String kPartsAmountLine = 'اكتب مبلغًا لكل بند';
const String kStageAmountLine = 'اكتب مبلغًا لكل مرحلة';
const String kAutoSplit = 'وزّع تلقائيًا';
const String kDeclinePriceLabel = 'رفض السعر';
const String kDeclineReasonField = 'سبب الرفض (اختياري)';
const String kStagesSheetSave = 'حفظ وقبول السعر';
const String kAcceptSend = 'قبول السعر';
const String kPriceConfirmTitle = 'تأكيد السعر الجديد';
const String kPriceConfirmSend = 'إرسال';
const String kPriceConfirmNoTakeBack = 'لا يمكن سحب السعر بعد إرساله.';

/// Above the send of the 19th price counter, the last one the talk takes (`kMaxCounters`, the round CHECK is 1..20 and the 20th can only be an
/// answer): the side that files it is told what follows, because no counter can follow it and nothing says so afterwards (offrw B6 review B,
/// L-5; drafts of the owner's words). One sentence for each side; the other side is the one named as answering.
const String kLastCounterByContractorLine = 'هذا آخر سعر يمكن اقتراحه: لا يبقى للعميل بعده إلا قبوله أو رفضه';
const String kLastCounterByCustomerLine = 'هذا آخر سعر يمكن اقتراحه: لا يبقى للمقاول بعده إلا قبوله أو رفضه';

/// Above the send of the REFUSAL that ends the talk (offrw B6b path review, F1): refusing the other side's counter as round 19 or 20 leaves no
/// counter to file and nothing to answer (`canCounter` and `canAnswer` are false), so the talk is over at a price the person has just refused. The
/// side that refuses is told so, one sentence for both sides (a draft of the owner's words; it reuses the words of «انتهت جولات التفاوض»).
const String kLastRefusalPriceLine = 'بعد رفضك تنتهي جولات التفاوض، ولا يمكن لأي منكما اقتراح سعر آخر';

/// The line a refusal sheet opened over [rounds] rounds says: the refusal it files is round [rounds] + 1, and from round 19 on ([kMaxCounters]) no
/// counter can follow it. Null for every refusal before that (the talk goes on: the other side may counter). An acceptance is final anyway, and
/// says nothing of the kind.
String? lastRefusalLine({required int rounds}) => rounds + 1 >= kMaxCounters ? kLastRefusalPriceLine : null;

/// The line a counter sheet opened over [rounds] rounds says: the counter it files is round [rounds] + 1, and when that is the last the talk takes
/// ([kMaxCounters]) the sheet says so. Null for every counter before it.
String? lastCounterLine({required int rounds, required bool asContractor}) =>
    rounds + 1 >= kMaxCounters ? (asContractor ? kLastCounterByContractorLine : kLastCounterByCustomerLine) : null;

// The one re-split of an agreed offer (offrw B2, plan §8.2, DECISIONS A.10): a customer's acceptance is never refused for sums (it
// cannot fix them), so an agreed offer may carry milestones or parts that do not add up to the agreed price. Its contractor lays
// the amounts out at that price, once.
const String kResplitLine = 'مبالغ العرض لا تساوي السعر المتفق عليه';
const String kResplitButton = 'وزّع المبالغ على السعر المتفق عليه';
const String kResplitSheetLine = 'وزّع مبالغ العرض لتساوي السعر المتفق عليه. تُعاد مرة واحدة ويُبلَّغ العميل.';
const String kStagesMustMatchAgreedLine = 'عدّل مبالغ المراحل لتساوي السعر المتفق عليه';
const String kResplitSend = 'حفظ التوزيع';
const String kResplitDone = 'تم توزيع المبالغ';
const String kResplitFailed = 'تعذر توزيع المبالغ، حاول مرة أخرى';

/// What a «سعر جديد» typed equal to the latest counter says (the server's `same_price` compares with the latest counter, a refused one
/// included, else with the offer's own price): it names that counter. «السعر الحالي» is the offer's price alone (the card's words).
String samePriceLine(num latest) => 'هذا هو آخر سعر مقترح ${priceLabelOf(latest)}، اكتب سعرًا مختلفًا';

/// A price with halalas (1,000.50) cannot be laid out over amount fields that take whole riyals. The sheet says so where the milestones
/// or the parts must add up to it, and what the contractor can do instead. (The app's and the site's price fields are whole riyals, so
/// only a raw API caller files such a price; the door itself accepts halalas.)
String halalaPriceLine(num price, {bool agreed = false}) {
  final String shown = exactAmount(price);
  // An AGREED price is final: every round after it is refused (`already_agreed`), so «ارفض السعر أو اقترح سعرًا» would send the contractor
  // to two doors that are shut. The re-split cannot be done from here, and the sentence says that (offrw B2c, B-R-2).
  if (agreed) {
    return 'السعر المتفق عليه $shown ريال فيه هللات، ولا تُكتب المبالغ هنا إلا بالريال الكامل، فلا يمكن توزيع المبالغ عليه من التطبيق.';
  }
  return 'السعر $shown ريال فيه هللات، ولا تُكتب المبالغ هنا إلا بالريال الكامل. ارفض السعر أو اقترح سعرًا بالريال الكامل.';
}

/// [price] with its halalas, «1,000.50» (`formatRiyals` rounds to whole riyals, which is right for a whole price and wrong above a line that
/// says «1,000.50»).
String exactAmount(num price) {
  final int halalas = (price * 100).round();
  return '${formatAmount(halalas ~/ 100)}.${(halalas % 100).toString().padLeft(2, '0')}';
}

/// «1,000 ريال», or «1,000.50 ريال» where the price carries halalas: a title and a footer about the same price must say the same number.
String priceLabelOf(num price) => priceHasHalalas(price) ? '${exactAmount(price)} ريال' : formatRiyals(price);

/// [priceLabelOf] without its unit, for a line that says the unit once after two figures («من 1,000.50 إلى 2,000 ريال»): a whole amount
/// is exactly `formatAmount`'s, an amount with halalas keeps them.
String priceFigureOf(num price) => priceHasHalalas(price) ? exactAmount(price) : formatAmount(price);

/// Whether [price] carries halalas.
bool priceHasHalalas(num price) => (price * 100).round() % 100 != 0;

/// The acceptance's button, naming the price it accepts: «قبول السعر 38,000 ريال».
String acceptPriceLabel(num price) => 'قبول السعر ${priceLabelOf(price)}';

/// «المجموع 30,000 من 38,000 ريال · المتبقي 8,000 ريال»; past the price, «… · الزيادة 2,000 ريال». A list adds up when nothing is
/// left over and nothing is over.
///
/// [sum] is what the rows hold, typed in whole-riyal boxes (whole by construction); [price] may be a stored one with halalas (an acceptance or
/// the re-split at the price on the table), so it keeps them and the gap is taken in whole halalas, never rounded to match the sum.
String stagesSumLine(num sum, num price) {
  final String head = 'المجموع ${formatAmount(sum)} من ${priceLabelOf(price)}';
  final int left = (price * 100).round() - (sum * 100).round();
  if (left == 0) return '$head · المتبقي ${priceLabelOf(0)}';
  return left > 0 ? '$head · المتبقي ${priceLabelOf(left / 100)}' : '$head · الزيادة ${priceLabelOf(-left / 100)}';
}

/// Whether the new price is far from the offer's price: more than half of it either way (LD-2). Exactly half is not. [current] is the
/// OFFER's price (what the card says «السعر الحالي»), never a counter that waits: a customer's 40,000 against a 100,000 offer must
/// not make a normal 95,000 look like a typing mistake.
bool priceJumpsFar(num price, num current) => current > 0 && (price - current).abs() * 2 > current;

/// The parts a contractor may re-split: the offer's own price lines, none when they are the old four-way `cost_*` lines read
/// from a legacy offer (those are drawn read only and nothing is sent for them).
List<QuotePriceLine> editableParts(ServiceApplication a) =>
    a.priceLines.any((QuotePriceLine l) => l.legacy) ? const <QuotePriceLine>[] : a.priceLines;

num _partsSum(ServiceApplication a) => sumOfAmounts(editableParts(a).map((QuotePriceLine l) => l.amount));

/// Whether the contractor accepting the price on the table must re-split first: the milestones carry amounts that do not add up
/// to it, or, in «سعر بالبنود», the parts do not (the server asks the same of a contractor's acceptance). A customer's
/// acceptance is never a re-split (the door does not refuse it for sums: it cannot fix them).
bool acceptNeedsResplit(ServiceApplication a) {
  final num price = a.standingPrice;
  if (a.stagesPriced && a.stagedTotal != price) return true;
  return a.priceMode == QuotePriceMode.parts && editableParts(a).isNotEmpty && _partsSum(a) != price;
}

/// Whether the contractor accepting the price on the table is shown the amounts first, to edit them in the same write: every case
/// [acceptNeedsResplit] holds, AND a total («سعر إجمالي») whose parts no longer add up to that price. The owner, 7 Dec 2026, first-hand:
/// «when the contractor accepts a new offer why the app did not ask the contractor to edit the milestones and the parts» (a total of
/// 100,000 in three parts was accepted at the customer's 95,000, and the parts still said 100,000). The door holds a total's parts to
/// nothing (0515 1a), so there the gap is asked once and may be sent as it is, as the first send asks it. The re-split after an agreement
/// keeps [acceptNeedsResplit]'s rule: its door takes no total's parts (0521's `quote_amounts_resplit`).
bool acceptAsksAmounts(ServiceApplication a) =>
    acceptNeedsResplit(a) ||
    (a.priceMode != QuotePriceMode.parts && editableParts(a).isNotEmpty && breakdownDisagrees(_partsSum(a), a.standingPrice));

/// Whether the contractor's page offers the re-split: the offer is pending, its price is AGREED (the latest round is an acceptance),
/// its milestones (or, in «سعر بالبنود», its parts) do not add up to that price, and it has not been re-split before (the door
/// answers `already_resplit` to a second). The server's rules, asked first.
bool resplitNeeded(ServiceApplication a) =>
    a.status == ServiceApplicationStatus.pending &&
    a.isAgreed &&
    !a.changes.any((OfferChange c) => c.kind == OfferChangeKind.resplit) &&
    acceptNeedsResplit(a);

/// What a sheet hands back when the price typed already crosses the other side's: the acceptance, instead.
enum _Handover { accept }

/// The page's own read of the offer a sheet is over: the offer as the server now holds it, or null when it is gone. A sheet calls
/// it ONLY when its write got no answer (a timeout), to see whether the write landed before it says anything (APP-FAIL-TIMEOUT).
/// A sheet opened with none cannot check, and says the failed line.
typedef ReadOffer = Future<ServiceApplication?> Function();

/// «سعر جديد» for either side. [asContractor]: the contractor's own sheet, which carries the milestones and parts of an offer
/// that has them. A price the sheet found already crossing the other side's, and that its person chose to accept, goes on to
/// [showAcceptPriceSheet] at the other side's price.
Future<bool> showNewPriceSheet(
  BuildContext context, {
  required UsersCubit usersCubit,
  required AskedService askedService,
  required ServiceApplication application,
  required bool asContractor,
  ReadOffer? readAgain,
  OfferDoorTrace? trace,
}) async {
  final Object? out = await showOfferSheet<Object?>(
    context,
    (BuildContext _) => _AmountsSheet(
      usersCubit: usersCubit,
      askedService: askedService,
      application: application,
      asContractor: asContractor,
      accepting: false,
      resplitting: false,
      readAgain: readAgain,
      trace: trace,
    ),
  );
  if (out == _Handover.accept) {
    if (!context.mounted) return false;
    return showAcceptPriceSheet(context,
        usersCubit: usersCubit,
        askedService: askedService,
        application: application,
        asContractor: asContractor,
        readAgain: readAgain,
        trace: trace);
  }
  return out == true;
}

/// «قبول السعر X ريال»: the other side's latest price accepted, with an optional message. The contractor whose milestones or
/// parts do not add up to it edits them first, in the amounts sheet ([acceptAsksAmounts]); everyone else gets the compact one.
Future<bool> showAcceptPriceSheet(
  BuildContext context, {
  required UsersCubit usersCubit,
  required AskedService askedService,
  required ServiceApplication application,
  required bool asContractor,
  ReadOffer? readAgain,
  OfferDoorTrace? trace,
}) async =>
    await showOfferSheet<bool>(
          context,
          (BuildContext _) => asContractor && acceptAsksAmounts(application)
              ? _AmountsSheet(
                  usersCubit: usersCubit,
                  askedService: askedService,
                  application: application,
                  asContractor: true,
                  accepting: true,
                  resplitting: false,
                  readAgain: readAgain,
                  trace: trace,
                )
              : _AcceptSheet(
                  usersCubit: usersCubit,
                  askedService: askedService,
                  application: application,
                  asContractor: asContractor,
                  readAgain: readAgain,
                  trace: trace),
        ) ??
        false;

/// The agreed offer's one re-split (CO46): its milestones, and in «سعر بالبنود» its parts, laid out at the agreed price. True once
/// sent.
Future<bool> showResplitSheet(
  BuildContext context, {
  required UsersCubit usersCubit,
  required AskedService askedService,
  required ServiceApplication application,
  ReadOffer? readAgain,
  OfferDoorTrace? trace,
}) async =>
    await showOfferSheet<bool>(
      context,
      (BuildContext _) => _AmountsSheet(
        usersCubit: usersCubit,
        askedService: askedService,
        application: application,
        asContractor: true,
        accepting: false,
        resplitting: true,
        readAgain: readAgain,
        trace: trace,
      ),
    ) ??
    false;

/// «رفض السعر»: the other side's latest price, refused with an optional reason.
Future<bool> showDeclinePriceSheet(
  BuildContext context, {
  required UsersCubit usersCubit,
  required AskedService askedService,
  required ServiceApplication application,
  bool asContractor = false,
  ReadOffer? readAgain,
  OfferDoorTrace? trace,
}) async =>
    await showOfferSheet<bool>(
      context,
      (BuildContext _) => _DeclineSheet(
          usersCubit: usersCubit,
          askedService: askedService,
          application: application,
          asContractor: asContractor,
          readAgain: readAgain,
          trace: trace),
    ) ??
    false;

/// The modal sheet every offer sheet rises in (the details sheet and the re-split sheet use it too).
Future<T?> showOfferSheet<T>(BuildContext context, WidgetBuilder builder) =>
    // Each sheet owns its fields and disposes them itself, once its route is gone (rev22, API-ONLY O-2).
    showModalBottomSheet<T>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.9),
      backgroundColor: Colors.transparent,
      builder: builder,
    );

/// An amount of riyals as the offer's own sheet types one (K1, `RiyalAmountFormatter`): any digits the keyboard sends (١٢٣ and ۱۲۳ too), grouped as typed
/// («38,000») where the text reads cleanly. A text it cannot read cleanly («4,5», «10.5», «4500.50», a letter, more than a price can be) is KEPT as typed and
/// named under its box ([_sentenceOf]): no key is refused, nothing is turned into another number, and nothing named is ever sent (offrw MONEY B1b, 6 Dec 2026;
/// the old box dropped every mark, so «4,5» was 45 and went).
List<TextInputFormatter> get _amountFormatters => const <TextInputFormatter>[RiyalAmountFormatter()];

/// What a box of riyals in these sheets holds, read by the ONE reader (`readAmountBox`, on goods' `readFormNumber`): a number only where the text is one the
/// box can send, in range. Never `quoteAmountOf`, which dropped every mark.
AmountBoxReading _readRiyals(String text) => readAmountBox(text, NumberBoxKind.whole, max: kMaxQuotePrice);

/// The sentence a box of these sheets says under itself, or null for a blank or a readable one. Every box here is a «from 1» box (a price of 0 is refused
/// at the counter, a row at 0 is refused by `allPositive`), so an over-range text says «من 1». The owner's words, 4 Dec 2026 (the sentence table, rows 1, 2, 4).
String? _sentenceOf(AmountBoxReading reading) => amountBoxSentence(reading.state, zeroValid: false);

/// The number a box gives the sheet, or null where the box holds what it cannot read («named»): NO value, never 0 and never a guess. A blank box is 0 (a row
/// left blank adds nothing). The ONE way these sheets say «named» to a getter: null. Whatever is derived from a box (a sum, a split, a hint, the fingerprint
/// of a body) is null or hidden while any box it reads is null, and the send asks the named set first ([_AmountsSheetState._numbersOrRefuse]).
num? _numberOf(AmountBoxReading reading) => _sentenceOf(reading) != null ? null : amountBoxValueOf(reading);

/// A sheet's field: its hint is its label, white on the sheet's ground. [errorText] is the sentence a box that holds what it cannot read says under itself.
InputDecoration offerSheetField(String hint, {String? suffix, String? errorText}) => InputDecoration(
      labelText: hint,
      suffixText: suffix,
      errorText: errorText,
      errorMaxLines: 3,
      filled: true,
      fillColor: Colors.white,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(10.r), borderSide: BorderSide.none),
    );

/// The sheets' red (a sum off, a refusal) and amber (a warning asked once).
const Color kOfferSheetRed = Color(0xFFB3261E);
const Color kOfferSheetAmber = Color(0xFF9A6700);

/// A sheet's frame: its title, a line under it and its fields scroll; a refusal, the stuck line, [lastMove] (the line of a send no move can follow) and the button are PINNED under them,
/// so the send stays above the keyboard however long the fields are (house rule LY9; the reviewer drew the old frame, whose button
/// sat at the end of the scroll, 530 px under a 300 px keyboard on a 740 px phone). `QuoteFormSheet` pins its footer the same way.
Widget offerSheetFrame(
  BuildContext context, {
  required String title,
  String? line,
  required List<Widget> children,
  String? error,
  bool stuck = false,
  String? lastMove,
  required Widget button,
}) {
  return Padding(
    padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
    child: Directionality(
      textDirection: TextDirection.rtl,
      child: Container(
        decoration: BoxDecoration(
          color: MyStyles.c1,
          borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Flexible(
              child: SingleChildScrollView(
                key: const ValueKey<String>('offerSheetScroll'),
                padding: EdgeInsets.fromLTRB(16.r, 16.r, 16.r, 4.r),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    Text(title, key: const ValueKey<String>('priceSheetTitle'), style: TextStyle(fontSize: 15.r, fontWeight: FontWeight.bold)),
                    if (line != null) ...<Widget>[
                      SizedBox(height: 4.h),
                      Text(line, key: const ValueKey<String>('priceSheetLine'), style: TextStyle(fontSize: 11.5.r, color: Colors.black54)),
                    ],
                    SizedBox(height: 12.h),
                    ...children,
                  ],
                ),
              ),
            ),
            Padding(
              key: const ValueKey<String>('offerSheetFooter'),
              padding: EdgeInsets.fromLTRB(16.r, 6.h, 16.r, 16.r),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  if (error != null) ...<Widget>[
                    Text(error, key: const ValueKey<String>('priceSheetError'), style: TextStyle(fontSize: 11.5.r, color: kOfferSheetRed)),
                    SizedBox(height: 6.h),
                  ],
                  if (stuck) ...<Widget>[
                    Text(kStuckLine, key: const ValueKey<String>('offerStuckLine'), style: TextStyle(fontSize: 11.5.r, color: kOfferSheetRed)),
                    SizedBox(height: 6.h),
                  ],
                  // The last move this talk takes, said above the button that files it (B6 review B, L-5).
                  if (lastMove != null) ...<Widget>[
                    Text(lastMove,
                        key: const ValueKey<String>('offerSheetLastMove'), style: TextStyle(fontSize: 11.5.r, height: 1.4, color: kOfferSheetAmber)),
                    SizedBox(height: 6.h),
                  ],
                  SizedBox(height: 4.h),
                  button,
                ],
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

/// What a price round files of [raw], in CODE POINTS: the text trimmed and every run of white space made one space, exactly as `clampRoundNote`
/// does before it cuts (which this never does: it reports a message that is too long, never one it has already cut). The round the door counts
/// is this one (`round_note_long`, 280), so the counter, the three price sheets' limit checks and what is filed all say the same number: a
/// message of 140 letters, a blank line and 139 letters files as 280, not 281 (offrw B6b path review, F4).
int roundNoteLength(String raw) => codePointCount(raw.trim().replaceAll(RegExp(r'\s+'), ' '));

/// A message's field with its count in CODE POINTS — what the server counts (0489's `round_note_long`, Ajv's maxLength),
/// not what a field's own `maxLength` counts (a letter with its marks as one): «280 / 280» is the most the door takes. [count] says how a
/// sheet's message is counted, because the sheets file it differently: the schedule sheets send it trimmed ([quoteMessageLength], the default:
/// its lines stay lines), the price sheets send what `clampRoundNote` files, trimmed and collapsed ([roundNoteLength]). Leading and trailing
/// spaces are not the person's words in either (offrw B6b, b2cfix «Left» 2).
class OfferMessageField extends StatelessWidget {
  const OfferMessageField(
      {super.key, required this.controller, required this.hint, required this.onChanged, this.count = quoteMessageLength, this.readOnly = false});

  final TextEditingController controller;
  final String hint;
  final VoidCallback onChanged;

  /// The number the counter shows and the red is judged by.
  final int Function(String text) count;

  /// Held while the sheet's send is in flight (the look stays: not `enabled`).
  final bool readOnly;

  @override
  Widget build(BuildContext context) {
    final int n = count(controller.text);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        TextField(
          key: const ValueKey<String>('priceSheetMessage'),
          controller: controller,
          minLines: 2,
          maxLines: 4,
          readOnly: readOnly,
          onChanged: (_) => onChanged(),
          decoration: offerSheetField(hint),
        ),
        Align(
          alignment: AlignmentDirectional.centerEnd,
          child: Text(
            '$n / ${QuoteRound.maxNoteLength}',
            key: const ValueKey<String>('priceSheetCount'),
            textDirection: TextDirection.ltr,
            style: TextStyle(fontSize: 10.5.r, color: n > QuoteRound.maxNoteLength ? kOfferSheetRed : Colors.black45),
          ),
        ),
      ],
    );
  }
}

/// One list of amounts that must add up to a price — the milestones, or the parts — each row editable under its name, with its
/// running sum, «وزّع تلقائيًا» and the sentence where the price cannot be split. [keyOf] names a row's field; [ends] says, under
/// a milestone's name, when it ends (empty for a part).
class _AmountList {
  _AmountList({
    required this.name,
    required List<String> titles,
    required List<num> amounts,
    required this.keyOf,
    List<String>? ends,
    List<String>? endKeys,
  })  : titles = <String>[...titles],
        ends = ends ?? List<String>.filled(titles.length, ''),
        endKeys = endKeys ?? List<String>.filled(titles.length, ''),
        controllers = <TextEditingController>[
          for (final num a in amounts) TextEditingController(text: quoteAmountOpenText(a)),
        ];

  /// The list's name in keys: `stages` or `parts` (`priceSheetStagesSum`, `priceSheetAutoParts` …).
  final String name;
  final List<String> titles;
  final List<String> ends;
  final List<String> endKeys;
  final List<TextEditingController> controllers;
  final String Function(int) keyOf;

  /// Set once «وزّع تلقائيًا» found no whole-riyal split of the price over these rows.
  bool cannotSplit = false;

  /// A box's id in the sheet's gate and footer: `stages:0`, `parts:1`.
  String idAt(int i) => '$name:$i';

  /// What row [i] holds, read by the one reader.
  AmountBoxReading readAt(int i) => _readRiyals(controllers[i].text);

  /// The sentence row [i] says under itself, or null for a blank or a readable row.
  String? sentenceAt(int i) => _sentenceOf(readAt(i));

  /// Whether any row holds what it cannot read: a named row has NO value, so no sum, no split and no hint is drawn from the list while this is true.
  bool get anyHeld {
    for (int i = 0; i < controllers.length; i++) {
      if (sentenceAt(i) != null) return true;
    }
    return false;
  }

  /// Row [i]'s number: null where the row holds what it cannot read, 0 for a blank one.
  num? amountAt(int i) => _numberOf(readAt(i));

  /// Every row's number, or null while any row is named (a list with a row of no value has no amounts to send, to add up or to split).
  List<num>? get amounts {
    final List<num> out = <num>[];
    for (int i = 0; i < controllers.length; i++) {
      final num? a = amountAt(i);
      if (a == null) return null;
      out.add(a);
    }
    return out;
  }

  /// The rows added up, or null while any row is named.
  num? get sum => amounts?.fold<num>(0, (num a, num b) => a + b);

  /// Every row is readable and above zero. False while any row is named: a row of no value is not a positive one.
  bool get allPositive {
    final List<num>? all = amounts;
    return all != null && all.every((num a) => a > 0);
  }

  void dispose() {
    for (final TextEditingController c in controllers) {
      c.dispose();
    }
  }

  /// «وزّع تلقائيًا»: the rows suggested for [price], typed in; nothing is saved until the contractor sends. Nothing is typed over a row that is named: the
  /// button is off then, and this does nothing if it is reached all the same.
  void autoSplit(num price) {
    final List<num>? weights = amounts;
    if (weights == null) return;
    final List<num>? out = suggestSplit(weights, price);
    cannotSplit = out == null;
    if (out == null) return;
    for (int i = 0; i < out.length; i++) {
      controllers[i].text = quoteAmountText(out[i]);
    }
  }

  /// Each row: its name, when it ends as the offer's cards say it («حتى 15 ديسمبر»; an older offer's, its days), and under them
  /// its amount across the sheet's width, as the offer's sheet lays a milestone's price under its name. Beside the name, two
  /// fifths of a 360-wide phone cut «1,250,000» short, and at text ×1.3 ran every amount into «ريال» (drawn in the phone's own
  /// face, 21 Nov 2026). The sum line, «وزّع تلقائيًا» and the sentence where it cannot split come after the rows.
  ///
  /// Each row says its own sentence under its box while it holds what it cannot read, except the row the footer is saying ([footId]): one sentence in view for
  /// one box. The sum line and «وزّع تلقائيًا» need a [price] AND rows that all have a value: while the price or any row is named the sum line is hidden and
  /// the button is off, so nothing is added up or typed over a box of no value.
  List<Widget> rows(
          {required num? price, required VoidCallback onChanged, required VoidCallback onAuto, bool canAuto = true, String? footId, bool held = false}) =>
      <Widget>[
        for (int i = 0; i < controllers.length; i++)
          Padding(
            padding: EdgeInsets.only(bottom: 10.h),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(titles[i], maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w700)),
                if (ends[i].isNotEmpty)
                  Text(ends[i], key: ValueKey<String>(endKeys[i]), style: TextStyle(fontSize: 11.5.r, color: Colors.black54)),
                SizedBox(height: 6.h),
                TextField(
                  key: ValueKey<String>(keyOf(i)),
                  controller: controllers[i],
                  keyboardType: TextInputType.number,
                  readOnly: held,
                  inputFormatters: _amountFormatters,
                  // Digits stay left-to-right inside the RTL sheet, as the offer's sheet keeps them.
                  textDirection: TextDirection.ltr,
                  textAlign: TextAlign.right,
                  onChanged: (_) => onChanged(),
                  // «المبلغ» says itself inside an empty box and never floats: the row's name over the box is its label, and a
                  // floating one sat on the «حتى» line above it.
                  decoration: offerSheetField('المبلغ', suffix: 'ريال', errorText: footId == idAt(i) ? null : sentenceAt(i))
                      .copyWith(floatingLabelBehavior: FloatingLabelBehavior.never),
                ),
              ],
            ),
          ),
        // No sum line until there is a price to add up to: «المجموع 1,250,000 من 0 ريال · الزيادة 1,250,000 ريال» in red was the first thing
        // a contractor read when the sheet opened, before a digit was typed (B-L-8).
        if ((price, sum) case (final num shown, final num total) when shown > 0)
          Text(
            stagesSumLine(total, shown),
            key: ValueKey<String>('priceSheet${name == 'stages' ? 'Stages' : 'Parts'}Sum'),
            style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w700, color: total == shown ? MyStyles.c2 : kOfferSheetRed),
          ),
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: TextButton.icon(
            key: ValueKey<String>('priceSheetAuto${name == 'stages' ? 'Stages' : 'Parts'}'),
            onPressed: price != null && price > 0 && canAuto && !anyHeld ? onAuto : null,
            icon: Icon(Icons.auto_fix_high, size: 16.r),
            label: Text(kAutoSplit, style: TextStyle(fontSize: 12.r)),
          ),
        ),
        if (cannotSplit)
          Text(kCannotSplitLine,
              key: ValueKey<String>('priceSheetCannotSplit${name == 'stages' ? 'Stages' : 'Parts'}'),
              style: TextStyle(fontSize: 11.5.r, color: kOfferSheetRed)),
      ];
}

/// The milestones as a list of amounts under their names and end dates.
_AmountList _stageList(List<ProposedStage> stages, {required String today}) => _AmountList(
      name: 'stages',
      titles: <String>[for (final ProposedStage s in stages) s.title],
      amounts: <num>[for (final ProposedStage s in stages) s.amount],
      keyOf: (int i) => 'priceSheetStage-${stages[i].id}',
      ends: <String>[for (final ProposedStage s in stages) stageEndLabel(s, today: today)],
      endKeys: <String>[for (final ProposedStage s in stages) 'priceSheetStageEnd-${s.id}'],
    );

/// The milestones as typed: each keeps its key, title, days, words and end date (0501: a round moves no date); only its amount
/// moves.
List<ProposedStage> _typedStages(List<ProposedStage> base, List<num> amounts) => <ProposedStage>[
      for (int i = 0; i < base.length; i++)
        ProposedStage(
          id: base[i].id,
          title: base[i].title,
          amount: amounts[i],
          durationDays: base[i].durationDays,
          note: base[i].note,
          endsOn: base[i].endsOn,
        ),
    ];

/// What a send files, once none of the boxes it reads is named: the price, and the amounts of the lists that are drawn (null for a list that is not).
typedef _Numbers = ({num price, List<num>? stages, List<num>? parts});

/// The sheet of an amounts-carrying round: «سعر جديد» (either side; the contractor's carries the lists), the contractor's
/// acceptance of a price their lists do not add up to ([accepting]), or the one re-split of an agreed offer ([resplitting]: no
/// price, no message, no round; only the lists that do not add up, laid out at the agreed price).
class _AmountsSheet extends StatefulWidget {
  const _AmountsSheet({
    required this.usersCubit,
    required this.askedService,
    required this.application,
    required this.asContractor,
    required this.accepting,
    required this.resplitting,
    this.readAgain,
    this.trace,
  });

  final UsersCubit usersCubit;
  final AskedService askedService;
  final ServiceApplication application;
  final bool asContractor;
  final bool accepting;
  final bool resplitting;
  final ReadOffer? readAgain;
  final OfferDoorTrace? trace;

  @override
  State<_AmountsSheet> createState() => _AmountsSheetState();
}

class _AmountsSheetState extends State<_AmountsSheet> with OfferMeterWait<_AmountsSheet> {
  final TextEditingController _price = TextEditingController();
  final TextEditingController _note = TextEditingController();
  // The rounds this sheet's page had read when it opened: what the door is told, whatever happens to the page meanwhile. Read in
  // initState, not lazily: a `late final` is first read at the send, which is exactly the count that must NOT be used.
  late final int _opened;
  // The contractor's own sheet on an offer whose milestones carry amounts: they are re-split with the price (0489).
  // A re-split lists only what does not add up: the door asks both sums to be the agreed price AFTER it, and rewrites nothing else.
  late final _AmountList? _stages = widget.asContractor &&
          widget.application.stagesPriced &&
          (!widget.resplitting || widget.application.stagedTotal != _standing)
      ? _stageList(widget.application.proposedStages, today: riyadhToday())
      : null;
  // And its parts, where it has real ones: the legacy cost lines are drawn read only and nothing is sent for them.
  late final _AmountList? _parts = widget.asContractor &&
          editableParts(widget.application).isNotEmpty &&
          (!widget.resplitting || (_partsMode && _partsSum(widget.application) != _standing))
      ? _AmountList(
          name: 'parts',
          titles: <String>[for (final QuotePriceLine l in editableParts(widget.application)) l.label],
          amounts: <num>[for (final QuotePriceLine l in editableParts(widget.application)) l.amount],
          keyOf: (int i) => 'priceSheetPart-${i + 1}',
        )
      : null;
  String? _error;

  /// The box whose sentence the footer is saying, and the sentence: that box's own copy under it is hidden while the footer says it (one sentence in view for
  /// one box). Cleared by the next edit of any box.
  ({String id, String sentence})? _gate;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _opened = widget.application.rounds.length;
  }

  @override
  void dispose() {
    _price.dispose();
    _note.dispose();
    _stages?.dispose();
    _parts?.dispose();
    super.dispose();
  }

  /// The latest counter's price (the server's `same_price` reads it) and what an acceptance accepts.
  num get _standing => widget.application.standingPrice;

  /// The offer's own price: «السعر الحالي», as the card says it, and what the big-jump warning measures against.
  num get _offerPrice => widget.application.price;

  /// The customer's counter that waits for THIS contractor and differs from the offer's price (a customer's counter never moves the
  /// price, 0512: only the contractor's own counter and any acceptance do). The twin on the customer's sheet cannot arise: the
  /// contractor's counter that waits for the customer IS the offer's price.
  bool get _customerCounterWaits {
    final ServiceApplication a = widget.application;
    return widget.asContractor && a.canAnswer && a.awaitingRoundFrom == RoundBy.contractor && _standing > 0 && _standing != a.price;
  }

  /// The typed price is drawn as a box only in a new price: an acceptance and the re-split are at the price on the table. The ONE place that is written: the
  /// build, the gate and the price's own sentence all ask it.
  bool get _priceDrawn => !widget.accepting && !widget.resplitting;

  AmountBoxReading get _priceReading => _readRiyals(_price.text);

  /// The price this round is at: the one typed (0 for a blank box, NULL for one that holds what it cannot read: no value), or, accepting, the one on the table.
  num? get _atPrice => _priceDrawn ? _numberOf(_priceReading) : _standing;

  /// The first box on screen that holds what it cannot read, with the sentence it says: the price, then the milestones, then the parts (the order they are drawn
  /// in). Null when every box on screen is blank or readable. Only the boxes the build draws are asked: [_priceDrawn], and the lists that exist.
  ({String id, String sentence})? get _firstHeld {
    if (_priceDrawn) {
      final String? sentence = _sentenceOf(_priceReading);
      if (sentence != null) return (id: 'price', sentence: sentence);
    }
    for (final _AmountList? list in <_AmountList?>[_stages, _parts]) {
      if (list == null) continue;
      for (int i = 0; i < list.controllers.length; i++) {
        final String? sentence = list.sentenceAt(i);
        if (sentence != null) return (id: list.idAt(i), sentence: sentence);
      }
    }
    return null;
  }

  /// The id of the box the footer is saying the sentence of right now, or null: the refused send named it, and nothing was edited since.
  String? get _footId => _gate != null && _error == _gate!.sentence ? _gate!.id : null;

  /// A box was edited (the price, a row or the message): every line the footer says is about the values the last send checked ([_gate]'s sentence about a box, the
  /// price that is 0, the price that is the one on the table, the message that is missing or too long, what a door answered), and the values have changed, so
  /// the lines go in the same frame and one sentence about a box is in view (offrw MONEY B1b, fix round 1, the review's F2). The one line that stays is the
  /// wait after a 429 while it runs: it says the door is waiting, not what is in a box, and the send stays off for it.
  void _edited() => setState(() {
        if (!metered) _error = null;
        _gate = null;
      });

  /// What a send files, or null while any box on screen holds what it cannot read (the numbers of those boxes do not exist).
  _Numbers? get _numbers {
    final num? price = _atPrice;
    if (price == null) return null;
    final _AmountList? stageList = _stages, partList = _parts;
    final List<num>? stages = stageList?.amounts, parts = partList?.amounts;
    if ((stageList != null && stages == null) || (partList != null && parts == null)) return null;
    return (price: price, stages: stages, parts: parts);
  }

  /// Asks the named set FIRST, before any other check of a send: the numbers to file, or null after saying (in the footer) the sentence of the first box that holds
  /// what it cannot read. A named box never reaches [_confirm]: not as a number, not as 0.
  _Numbers? _numbersOrRefuse() {
    final ({String id, String sentence})? held = _firstHeld;
    if (held == null) return _numbers;
    setState(() {
      _error = held.sentence;
      _gate = (id: held.id, sentence: held.sentence);
    });
    return null;
  }

  bool get _partsMode => widget.application.priceMode == QuotePriceMode.parts;

  /// The milestones add up to the price AND each is above zero (the door's `stage_unpriced`, 0512: a milestone at zero is refused).
  bool get _stagesOk {
    final _AmountList? stages = _stages;
    if (stages == null) return true;
    final num? sum = stages.sum, price = _atPrice;
    return sum != null && price != null && sum == price && stages.allPositive;
  }

  /// Accepting (or re-splitting) at a price with halalas, over milestones, or parts that must add up: whole-riyal fields cannot match it.
  bool get _halalaMismatch =>
      (widget.accepting || widget.resplitting) &&
      priceHasHalalas(_standing) &&
      (_stages != null || (_parts != null && _partsMode));

  /// In «سعر بالبنود» the parts ARE the price; in «سعر إجمالي» they may differ (a warning, asked once).
  bool get _partsOk {
    final _AmountList? parts = _parts;
    if (parts == null) return true;
    if (!parts.allPositive) return false;
    final num? sum = parts.sum, price = _atPrice;
    return !_partsMode || (sum != null && price != null && sum == price);
  }

  /// The parts and the price, when the parts do not add up to a typed price in «سعر إجمالي» (a warning, asked once): null while the price or any part is named
  /// (no number is added up from a box of no value).
  ({num sum, num price})? get _partsGap {
    final _AmountList? parts = _parts;
    if (parts == null || _partsMode) return null;
    final num? sum = parts.sum, price = _atPrice;
    if (sum == null || price == null || !breakdownDisagrees(sum, price)) return null;
    return (sum: sum, price: price);
  }

  /// The very send this door was just refused, over the very same offer (APP-RE-STUCK): not offered again. Never while a box is named: no send was refused with a
  /// text that cannot be sent, and the fingerprint is only ever made of numbers.
  bool get _stuck =>
      _firstHeld == null &&
      widget.usersCubit.offerRefusals.isStuck(_door, widget.application.quoteKey,
          body: _bodyFingerprint(), state: offerStateFingerprint(widget.application));

  String get _door => widget.resplitting ? 'resplit' : (widget.accepting ? 'accept' : 'counter');

  /// What this sheet would send, as a string: the price, the message and the amounts of each list.
  /// Asked only while no box is named ([_stuck] and the sends ask the named set first): the numbers of a named box do not exist.
  String _bodyFingerprint() =>
      '$_atPrice|${_note.text.trim()}|${_stages?.amounts?.join(',')}|${_parts?.amounts?.join(',')}';

  /// Off while the price or any row on screen holds what it cannot read, as well as for every reason it was off before.
  bool get _canSend =>
      !_sending &&
      !metered &&
      _firstHeld == null &&
      !_stuck &&
      _stagesOk &&
      _partsOk &&
      (!widget.resplitting || _stages != null || _parts != null);

  Future<bool> _confirm(num price) async {
    final bool far = priceJumpsFar(price, _offerPrice);
    final ({num sum, num price})? gap = _partsGap;
    final bool? yes = await showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          key: const ValueKey<String>('priceConfirm'),
          scrollable: true,
          title: Text(kPriceConfirmTitle, style: MyStyles.textsmall.copyWith(color: MyStyles.c2, fontWeight: FontWeight.bold)),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              // The price the person TYPED in the whole-riyal box (K1): whole by construction, so its drawing is left as it was (offrw MONEY B4, class c).
              Text(formatRiyals(price),
                  key: const ValueKey<String>('priceConfirmFigure'),
                  style: MyStyles.textsmall.copyWith(color: Colors.black87, fontWeight: FontWeight.bold)),
              SizedBox(height: 4.h),
              Text(riyalsInWords(price),
                  key: const ValueKey<String>('priceConfirmWords'), style: MyStyles.textsmall.copyWith(color: Colors.black87)),
              if (far) ...<Widget>[
                SizedBox(height: 8.h),
                Text(
                  'يختلف هذا السعر كثيرًا عن السعر الحالي ${priceLabelOf(_offerPrice)}. تأكد من الرقم قبل الإرسال.',
                  key: const ValueKey<String>('priceConfirmBigJump'),
                  style: MyStyles.textsmall.copyWith(color: kOfferSheetRed, fontWeight: FontWeight.bold),
                ),
              ],
              if (gap != null) ...<Widget>[
                SizedBox(height: 8.h),
                Text(kBreakdownMismatchTitle,
                    key: const ValueKey<String>('priceConfirmPartsTitle'),
                    style: MyStyles.textsmall.copyWith(color: kOfferSheetAmber, fontWeight: FontWeight.bold)),
                Text(breakdownMismatchText(gap.sum, price),
                    key: const ValueKey<String>('priceConfirmParts'), style: MyStyles.textsmall.copyWith(color: Colors.black87)),
              ],
              SizedBox(height: 8.h),
              Text(kPriceConfirmNoTakeBack, style: MyStyles.textsmall.copyWith(color: Colors.black54)),
            ],
          ),
          actions: <Widget>[
            TextButton(
                key: const ValueKey<String>('priceConfirmEdit'),
                onPressed: () => Navigator.of(ctx).pop(false),
                child: const Text(kBreakdownEdit)),
            TextButton(
                key: const ValueKey<String>('priceConfirmSend'),
                onPressed: () => Navigator.of(ctx).pop(true),
                child: Text(gap != null ? kBreakdownSendAnyway : kPriceConfirmSend)),
          ],
        ),
      ),
    );
    return yes == true;
  }

  /// The re-split: the amounts of the lists that were drawn, by key and by place, at the agreed price (no round, no new price).
  Future<void> _sendResplit() async {
    final _Numbers? typed = _numbersOrRefuse();
    if (typed == null) return;
    // The whole gate again, after the named set, as `_send` does (a key and a tap in the same frame).
    if (!_canSend) return;
    setState(() {
      _sending = true;
      _error = null;
    });
    final String body = _bodyFingerprint();
    final String state = offerStateFingerprint(widget.application);
    final List<ProposedStage> base = widget.application.proposedStages;
    final List<num>? stageAmounts = typed.stages;
    final OfferDoorResult r = await runOfferDoor(
      door: () async =>
          await widget.usersCubit.resplitOffer(
            askedService: widget.askedService,
            application: widget.application,
            stageAmounts: stageAmounts == null
                ? null
                : <StageAmount>[for (int i = 0; i < base.length; i++) (stageKey: base[i].id, amount: stageAmounts[i])],
            lineAmounts: typed.parts,
          ) !=
          null,
      failure: () => widget.usersCubit.lastQuoteFailureDetail,
      readFresh: widget.readAgain ?? () async => null,
      sentEvidence: (ServiceApplication fresh) => fresh.changes.any((OfferChange c) => c.kind == OfferChangeKind.resplit),
      otherwise: kResplitFailed,
    );
    if (!mounted) return;
    if (r.outcome == OfferDoorOutcome.sent && !r.recovered) sayOfferLine(context, kResplitDone);
    _settle(r, body: body, state: state);
  }

  Future<void> _send() async {
    if (widget.resplitting) return _sendResplit();
    final _Numbers? typed = _numbersOrRefuse();
    if (typed == null) return;
    // The button reads the gate when it is DRAWN: a key and a tap in the same frame reach this with the gate of the frame before (goods met it, IN-5). The whole
    // gate is asked again here, after the named set: the sums, the very send that was refused, the meter's wait.
    if (!_canSend) return;
    final num price = typed.price;
    if (!widget.accepting) {
      if (price <= 0 || price > kMaxQuotePrice) {
        setState(() => _error = 'اكتب سعرًا صحيحًا بالأرقام');
        return;
      }
      if (price == _standing) {
        setState(() => _error = samePriceLine(_standing));
        return;
      }
      if (_note.text.trim().isEmpty) {
        setState(() => _error = kMessageRequiredLine);
        return;
      }
    }
    if (roundNoteLength(_note.text) > QuoteRound.maxNoteLength) {
      setState(() => _error = kMessageTooLongLine);
      return;
    }
    // A new price is confirmed once, in words (LD-2); an acceptance is a price already on the table and is not.
    if (!widget.accepting) {
      setState(() => _error = null);
      if (!await _confirm(price) || !mounted) return;
    } else if (_partsGap case final ({num sum, num price}) gap) {
      // A total's parts that do not add up to the price accepted are asked about once, not refused, as the first send asks it (W4).
      setState(() => _error = null);
      final bool send = await showConfirmDialog(
        context,
        title: kBreakdownMismatchTitle,
        message: breakdownMismatchText(gap.sum, gap.price),
        confirmText: kBreakdownSendAnyway,
        cancelText: kBreakdownEdit,
        confirmColor: MyStyles.c2,
      );
      if (!send || !mounted) return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    final String body = _bodyFingerprint();
    final String state = offerStateFingerprint(widget.application);
    final RoundKind kind = widget.accepting ? RoundKind.accepted : RoundKind.counter;
    final OfferDoorResult r = await runOfferDoor(
      door: () async =>
          await widget.usersCubit.fileQuoteRound(
            askedService: widget.askedService,
            application: widget.application,
            kind: kind,
            price: price,
            note: _note.text,
            stages: typed.stages == null ? null : _typedStages(widget.application.proposedStages, typed.stages!),
            lineAmounts: typed.parts,
            seenRounds: _opened,
          ) !=
          null,
      failure: () => widget.usersCubit.lastQuoteFailureDetail,
      readFresh: widget.readAgain ?? () async => null,
      sentEvidence: (ServiceApplication fresh) => roundSentEvidence(fresh,
          opened: _opened,
          by: widget.asContractor ? RoundBy.contractor : RoundBy.customer,
          kind: kind,
          price: widget.accepting ? null : price),
      otherwise: widget.accepting ? kOfferSendFailedLine : 'تعذر إرسال السعر، حاول مرة أخرى',
    );
    if (!mounted) return;
    _settle(r, body: body, state: state);
  }

  /// What the sheet does with the door's answer (plan §13.1 items 6-8): closes on a send or on an offer that moved (the sentence
  /// said first, the opener reads once after it), stays on any other refusal, and waits after a 429.
  void _settle(OfferDoorResult r, {required String body, required String state}) {
    if (settleOfferSheet(context, r,
        memory: widget.usersCubit.offerRefusals,
        door: _door,
        quote: widget.application.quoteKey,
        body: body,
        state: state,
        trace: widget.trace)) {
      return;
    }
    setState(() {
      _sending = false;
      _error = r.sentence;
    });
    if (r.wait) startMeterWait();
  }

  /// A price that already crosses the other side's waits (§13.1 item 3): the contractor's at or under the customer's, the
  /// customer's at or over the contractor's. With a price waiting to be answered it offers the acceptance; with none (a
  /// customer's first price over the offer's) it says so, and the hire is the card's.
  Widget? _crossing(num? typed) {
    // A price that holds what the box cannot read has no value, so no hint is drawn from it.
    if (typed == null || widget.accepting || widget.resplitting || typed <= 0 || _standing <= 0) return null;
    final ServiceApplication a = widget.application;
    final RoundBy me = widget.asContractor ? RoundBy.contractor : RoundBy.customer;
    final bool waits = a.canAnswer && a.awaitingRoundFrom == me;
    if (!waits) {
      if (widget.asContractor) return null;
      // Nothing waits for the customer: the card's «قبول» hires at the OFFER's price, which a refused counter of the customer's own
      // never moved (0512 :451). So this compares with, and names, that price: not the latest counter (`_standing`), which here
      // may be the customer's own refused one (offer 100,000, her 80,000 refused: typing 85,000 is under the offer, not over it).
      final num offer = _offerPrice;
      if (offer <= 0 || typed < offer) return null;
      return Text('سعر العرض الحالي ${priceLabelOf(offer)} لا يزيد على ما كتبته. يمكنك قبول العرض مباشرة من بطاقته.',
          key: const ValueKey<String>('priceCrossHint'), style: TextStyle(fontSize: 11.5.r, color: kOfferSheetAmber));
    }
    // A price waits for this side: the one on the table (`_standing`) is the other side's counter, and it is what the acceptance takes.
    final bool crosses = widget.asContractor ? typed <= _standing : typed >= _standing;
    if (!crosses) return null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Text(
          widget.asContractor
              ? 'العميل اقترح ${priceLabelOf(_standing)}، وهو لا يقل عن السعر الذي كتبته. اقبله مباشرة بدل اقتراح سعر أقل.'
              : 'سعر المقاول ${priceLabelOf(_standing)} لا يزيد على ما كتبته. اقبله مباشرة بدل اقتراح سعر أعلى.',
          key: const ValueKey<String>('priceCrossHint'),
          style: TextStyle(fontSize: 11.5.r, color: kOfferSheetAmber),
        ),
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: TextButton(
            key: const ValueKey<String>('priceCrossAccept'),
            onPressed: _sending ? null : () => Navigator.of(context).pop(_Handover.accept),
            child: Text(acceptPriceLabel(_standing), style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold)),
          ),
        ),
      ],
    );
  }

  List<Widget> _legacyLines() {
    final List<QuotePriceLine> legacy = widget.application.priceLines.where((QuotePriceLine l) => l.legacy && l.amount > 0).toList();
    if (!widget.asContractor || _parts != null || legacy.isEmpty) return const <Widget>[];
    return <Widget>[
      SizedBox(height: 10.h),
      Text(kPartsLine, style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold)),
      for (final QuotePriceLine l in legacy)
        Padding(
          padding: EdgeInsets.only(top: 4.h),
          child: Row(children: <Widget>[
            Expanded(child: Text(l.label, style: TextStyle(fontSize: 12.r))),
            Text(priceLabelOf(l.amount), key: const ValueKey<String>('priceSheetLegacyLine'), style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w700)),
          ]),
        ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final num? atPrice = _atPrice;
    final num standing = _standing;
    final Widget? crossing = _crossing(atPrice);
    final String? footId = _footId;
    final _AmountList? stages = _stages;
    final _AmountList? parts = _parts;
    final bool accepting = widget.accepting;
    final bool resplitting = widget.resplitting;
    return offerSheetFrame(
      context,
      title: resplitting ? 'السعر المتفق عليه ${priceLabelOf(standing)}' : (accepting ? acceptPriceLabel(standing) : kNewPriceTitle),
      // The acceptance's instruction is the milestones' (or parts') own heading below the message: said once, not twice (B NIT 6).
      line: resplitting
          ? kResplitSheetLine
          : accepting
              ? null
              : (_offerPrice > 0 ? 'السعر الحالي ${priceLabelOf(_offerPrice)}' : null),
      // In the pinned footer, where it stays in view: the send is off and this is why.
      error: _error ?? (_halalaMismatch ? halalaPriceLine(standing, agreed: resplitting) : null),
      stuck: _stuck,
      // The 19th counter is the last one: no counter can follow it (an acceptance or a refusal is not a counter, and says nothing of the kind).
      lastMove: accepting || resplitting ? null : lastCounterLine(rounds: _opened, asContractor: widget.asContractor),
      children: <Widget>[
        if (_priceDrawn) ...<Widget>[
          if (_customerCounterWaits) ...<Widget>[
            Text('$kWaitingCustomerPriceLabel ${priceLabelOf(standing)}',
                key: const ValueKey<String>('priceSheetWaitingLine'), style: TextStyle(fontSize: 11.5.r, color: Colors.black54)),
            SizedBox(height: 8.h),
          ],
          TextField(
            key: const ValueKey<String>('priceSheetPrice'),
            controller: _price,
            keyboardType: TextInputType.number,
            // Held while the send is in flight: the number has left, and a box that still takes keys would show another (offrw MONEY B1b, fix round 1, the review's F3).
            // `readOnly`, not `enabled`: the box keeps its look.
            readOnly: _sending,
            inputFormatters: _amountFormatters,
            textDirection: TextDirection.ltr,
            textAlign: TextAlign.right,
            onChanged: (_) => _edited(),
            decoration: offerSheetField(kNewPriceField, suffix: 'ريال', errorText: footId == 'price' ? null : _sentenceOf(_priceReading)),
          ),
          if (crossing != null) ...<Widget>[SizedBox(height: 6.h), crossing],
          SizedBox(height: 10.h),
        ],
        // The acceptance's message field comes straight under the title: room for its floating label, as the compact sheet gives it (B-R-4).
        if (accepting) SizedBox(height: 8.h),
        if (!resplitting)
          OfferMessageField(
            controller: _note,
            hint: accepting ? kAcceptMessageField : kNewPriceMessageField,
            onChanged: _edited,
            count: roundNoteLength,
            readOnly: _sending,
          ),
        if (stages != null) ...<Widget>[
          SizedBox(height: 10.h),
          Text(resplitting ? kStagesMustMatchAgreedLine : (accepting ? kStagesMustMatchAcceptedLine : kStagesMustMatchLine),
              key: const ValueKey<String>('priceSheetStagesHeading'), style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold)),
          SizedBox(height: 8.h),
          ...stages.rows(
            price: atPrice,
            onChanged: _edited,
            onAuto: () => setState(() {
              if (atPrice != null) stages.autoSplit(atPrice);
            }),
            canAuto: !_halalaMismatch,
            footId: footId,
            held: _sending,
          ),
          // Not while a row is named: «اكتب مبلغًا لكل مرحلة» says a row is blank or zero, and a named row has its own sentence under it (V3).
          if (!stages.anyHeld && !stages.allPositive)
            Text(kStageAmountLine, key: const ValueKey<String>('priceSheetStagesAmount'), style: TextStyle(fontSize: 11.5.r, color: kOfferSheetRed)),
        ],
        if (parts != null) ...<Widget>[
          SizedBox(height: 10.h),
          Text(_partsMode ? kPartsMustMatchLine : kPartsLine,
              key: const ValueKey<String>('priceSheetPartsHeading'), style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold)),
          SizedBox(height: 8.h),
          ...parts.rows(
            price: atPrice,
            onChanged: _edited,
            onAuto: () => setState(() {
              if (atPrice != null) parts.autoSplit(atPrice);
            }),
            canAuto: !_halalaMismatch,
            footId: footId,
            held: _sending,
          ),
          if (!parts.anyHeld && !parts.allPositive)
            Text(kPartsAmountLine, key: const ValueKey<String>('priceSheetPartsAmount'), style: TextStyle(fontSize: 11.5.r, color: kOfferSheetRed)),
          // The amber line is drawn from the price and every part: not while either is named (V3).
          if (_partsGap case final ({num sum, num price}) gap)
            Text(breakdownMismatchText(gap.sum, gap.price),
                key: const ValueKey<String>('priceSheetPartsDiffer'), style: TextStyle(fontSize: 11.5.r, color: kOfferSheetAmber)),
        ],
        ..._legacyLines(),
      ],
      button: SizedBox(
        height: 42.h,
        child: ElevatedButton(
          key: const ValueKey<String>('priceSheetSend'),
          style: ElevatedButton.styleFrom(
            backgroundColor: MyStyles.c2,
            foregroundColor: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
          ),
          onPressed: _canSend ? _send : null,
          child: _sending
              ? SizedBox(width: 18.r, height: 18.r, child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
              : Text(resplitting ? kResplitSend : (accepting ? kStagesSheetSave : kNewPriceSend),
                  style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold)),
        ),
      ),
    );
  }
}

/// The compact acceptance: «قبول السعر X ريال» with an optional message. Nothing to re-split (a customer's acceptance never is,
/// and a contractor's whose lists already add up to the price).
class _AcceptSheet extends StatefulWidget {
  const _AcceptSheet({
    required this.usersCubit,
    required this.askedService,
    required this.application,
    required this.asContractor,
    this.readAgain,
    this.trace,
  });

  final UsersCubit usersCubit;
  final AskedService askedService;
  final ServiceApplication application;
  final bool asContractor;
  final ReadOffer? readAgain;
  final OfferDoorTrace? trace;

  @override
  State<_AcceptSheet> createState() => _AcceptSheetState();
}

class _AcceptSheetState extends State<_AcceptSheet> with OfferMeterWait<_AcceptSheet> {
  final TextEditingController _note = TextEditingController();
  late final int _opened;
  String? _error;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _opened = widget.application.rounds.length;
  }

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (roundNoteLength(_note.text) > QuoteRound.maxNoteLength) {
      setState(() => _error = kMessageTooLongLine);
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    final String body = _bodyFingerprint();
    final String state = offerStateFingerprint(widget.application);
    final OfferDoorResult r = await runOfferDoor(
      door: () async =>
          await widget.usersCubit.fileQuoteRound(
            askedService: widget.askedService,
            application: widget.application,
            kind: RoundKind.accepted,
            price: widget.application.standingPrice,
            note: _note.text,
            seenRounds: _opened,
          ) !=
          null,
      failure: () => widget.usersCubit.lastQuoteFailureDetail,
      readFresh: widget.readAgain ?? () async => null,
      sentEvidence: (ServiceApplication fresh) => roundSentEvidence(fresh,
          opened: _opened, by: widget.asContractor ? RoundBy.contractor : RoundBy.customer, kind: RoundKind.accepted),
    );
    if (!mounted) return;
    if (settleOfferSheet(context, r,
        memory: widget.usersCubit.offerRefusals,
        door: _door,
        quote: widget.application.quoteKey,
        body: body,
        state: state,
        trace: widget.trace)) {
      return;
    }
    setState(() {
      _sending = false;
      _error = r.sentence;
    });
    if (r.wait) startMeterWait();
  }

  static const String _door = 'accept';

  String _bodyFingerprint() => _note.text.trim();

  bool get _stuck => widget.usersCubit.offerRefusals.isStuck(_door, widget.application.quoteKey,
      body: _bodyFingerprint(), state: offerStateFingerprint(widget.application));

  @override
  Widget build(BuildContext context) {
    return offerSheetFrame(
      context,
      title: acceptPriceLabel(widget.application.standingPrice),
      error: _error,
      stuck: _stuck,
      children: <Widget>[
        // Room for the field's floating label under the title (drawn in the phone's face: it sat on the title's line).
        SizedBox(height: 8.h),
        OfferMessageField(controller: _note, hint: kAcceptMessageField, onChanged: () => setState(() {}), count: roundNoteLength),
      ],
      button: ProfileActionButton(
        key: const ValueKey<String>('priceSheetSend'),
        text: kAcceptSend,
        icon: Icons.check,
        busy: _sending,
        enabled: !metered && !_stuck,
        onTap: _send,
      ),
    );
  }
}

class _DeclineSheet extends StatefulWidget {
  const _DeclineSheet({
    required this.usersCubit,
    required this.askedService,
    required this.application,
    required this.asContractor,
    this.readAgain,
    this.trace,
  });

  final UsersCubit usersCubit;
  final AskedService askedService;
  final ServiceApplication application;
  final bool asContractor;
  final ReadOffer? readAgain;
  final OfferDoorTrace? trace;

  @override
  State<_DeclineSheet> createState() => _DeclineSheetState();
}

class _DeclineSheetState extends State<_DeclineSheet> with OfferMeterWait<_DeclineSheet> {
  final TextEditingController _note = TextEditingController();
  late final int _opened;
  String? _error;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _opened = widget.application.rounds.length;
  }

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (roundNoteLength(_note.text) > QuoteRound.maxNoteLength) {
      setState(() => _error = kMessageTooLongLine);
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    final String body = _bodyFingerprint();
    final String state = offerStateFingerprint(widget.application);
    final OfferDoorResult r = await runOfferDoor(
      door: () async =>
          await widget.usersCubit.fileQuoteRound(
            askedService: widget.askedService,
            application: widget.application,
            kind: RoundKind.declined,
            note: _note.text,
            seenRounds: _opened,
          ) !=
          null,
      failure: () => widget.usersCubit.lastQuoteFailureDetail,
      readFresh: widget.readAgain ?? () async => null,
      sentEvidence: (ServiceApplication fresh) => roundSentEvidence(fresh,
          opened: _opened, by: widget.asContractor ? RoundBy.contractor : RoundBy.customer, kind: RoundKind.declined),
    );
    if (!mounted) return;
    if (settleOfferSheet(context, r,
        memory: widget.usersCubit.offerRefusals,
        door: _door,
        quote: widget.application.quoteKey,
        body: body,
        state: state,
        trace: widget.trace)) {
      return;
    }
    setState(() {
      _sending = false;
      _error = r.sentence;
    });
    if (r.wait) startMeterWait();
  }

  static const String _door = 'decline';

  String _bodyFingerprint() => _note.text.trim();

  bool get _stuck => widget.usersCubit.offerRefusals.isStuck(_door, widget.application.quoteKey,
      body: _bodyFingerprint(), state: offerStateFingerprint(widget.application));

  @override
  Widget build(BuildContext context) {
    return offerSheetFrame(
      context,
      title: kDeclinePriceLabel,
      line: 'رفض السعر المقترح ${priceLabelOf(widget.application.standingPrice)}',
      error: _error,
      stuck: _stuck,
      lastMove: lastRefusalLine(rounds: _opened),
      children: <Widget>[
        OfferMessageField(controller: _note, hint: kDeclineReasonField, onChanged: () => setState(() {}), count: roundNoteLength),
      ],
      button: ProfileActionButton(
        key: const ValueKey<String>('declineSheetSend'),
        text: kDeclinePriceLabel,
        icon: Icons.close,
        color: kOfferSheetRed,
        busy: _sending,
        enabled: !metered && !_stuck,
        onTap: _send,
      ),
    );
  }
}
