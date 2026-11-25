// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «حدد السعر» (offrw B2, push 4a; plan §3.3 A6, §6.5d, §13.1 B4 item 2 and B2+B5 items 10-11, B4a's door: B4A-SITE-HALF.md §0
// item 5 and §1.1): what an offer sent with its price or its period blank still owes, the values its sheet opens on, the body it
// sends, and how the sheet knows afterwards that the write landed. Pure: the sheet (`QuoteFormSheet(mode: setPrice)`), the opener
// in the offer's page and the tests all read these, so the three never disagree about what is editable and what is sent.
import '../../../data/api/offer_edits.dart';
import '../../../data/models/offer_change_model.dart';
import '../../../data/models/service_application_model.dart';
import 'offer_path.dart' show kSetDatesButton, kSetDatesNotifies, kSetPriceButton, offerHasLengthOnly;
import 'quote_form.dart' show QuoteSheetValues, kFirstLineNames, stagesByEnd;
import 'quote_terms.dart';

/// «تحديد السعر» / «تحديد المواعيد»: the sheet's send button.
const String kSetPriceSend = 'تحديد السعر';
const String kSetDatesSend = 'تحديد المواعيد';

/// What the sheet says under its title «حدد السعر» (the pseudo-step's own line); under «حدد مواعيد التنفيذ» it is [kSetDatesNotifies].
const String kSetPriceNotifies = 'يُبلَّغ العميل عند تحديده';

/// The ✓'s words once it went.
const String kSetPriceDone = 'تم تحديد السعر';
const String kSetDatesDone = 'تم تحديد المواعيد';

/// In the pseudo-step's place while the price is owed AND a counter waits (the customer's, on an offer sent without a price): the
/// door answers `round_open` to every «حدد السعر» then (0513 :256-260: a waiting counter holds the price), so the button is not drawn;
/// the three answers are, and answering is the way forward. A draft of the owner's words.
const String kSetPriceAnswerFirstLine = 'اقبل السعر المقترح أو ارفضه أولًا، ثم حدد السعر';

/// What an offer still owes, and so what its sheet lets the contractor write: only what is missing (0513: a value the offer has is
/// never changed here, `already_priced`). The sheet sends ONLY the missing half: the price (with its mode and parts) where the price is owed,
/// the dates where the period is, and the server refuses the other half (a price sent while the price stands, dates sent while the period does).
class SetPriceNeeds {
  const SetPriceNeeds({
    required this.price,
    required this.period,
    required this.lengthOnly,
    this.counterWaits = false,
  });

  /// The offer was sent with no price (or has none): the price, the way it is priced and its parts are owed, and the milestones'
  /// amounts are the contractor's to split.
  final bool price;

  /// The offer has no DATES (a length and no dates, filed before the period, counts as none): both days are owed.
  final bool period;

  /// A length and no dates: an offer from before 0501.
  final bool lengthOnly;

  /// The price AND the period both stand: the door answers `already_priced` to every press (0513 :230-233). A-F3: the button does not come back.
  /// A `priced` step does NOT decide it (0515, the lead's decision on B4a's LOW-2 and on the review of B3): the deployed D13's re-file could put a
  /// price back to zero or clear the period, and an offer missing either half is given it by «حدد السعر» whatever steps it has, so the button
  /// stays until both halves stand. (Priced steps stay at most two an offer: nothing blanks a price or a period after 0515, so the count is
  /// no part of the rule and 0513's «once by its row» is gone from the server.)
  bool get alreadyPriced => !price && !period;

  /// The latest round is a counter (the customer's, on an offer sent without a price): it waits for its answer.
  final bool counterWaits;

  factory SetPriceNeeds.of(ServiceApplication offer) => SetPriceNeeds(
        price: !offer.hasPrice,
        period: !offer.hasPeriod,
        lengthOnly: offerHasLengthOnly(offer),
        counterWaits: offer.latestRound?.kind == RoundKind.counter,
      );

  /// Something is owed at all (the price or the period): the door answers `already_priced` otherwise.
  bool get any => price || period;

  /// The price is owed and a counter waits: the door answers `round_open` (0513 :256-260), so the button waits for the answer.
  bool get held => any && price && counterWaits;

  /// The door may be drawn and pressed: something is owed, it was not used, and no counter holds the price.
  bool get open => any && !held;

  /// Only the dates of a priced offer: «حدد مواعيد التنفيذ», not «حدد السعر» (CO38; B-L-1: also an offer with neither dates nor days,
  /// whose price stands: the sheet sets dates alone, so it says «تحديد المواعيد» and «تم تحديد المواعيد», never «تم تحديد السعر»).
  bool get datesOnly => !price && period;

  String get title => datesOnly ? kSetDatesButton : kSetPriceButton;
  String get sendLabel => datesOnly ? kSetDatesSend : kSetPriceSend;
  String get doneLine => datesOnly ? kSetDatesDone : kSetPriceDone;
}

/// The values the sheet opens on, from the offer as it stands: its price and how it is priced, its parts (the contractor's own,
/// never the old cost lines), its dates and its milestones as they are. A price still owed opens with the first send's two
/// named rows, so the parts mode has somewhere to start.
QuoteSheetValues setPriceInitial(ServiceApplication offer) {
  final List<QuotePriceLine> own = <QuotePriceLine>[for (final QuotePriceLine l in offer.priceLines) if (!l.legacy) l];
  return QuoteSheetValues(
    total: offer.hasPrice ? offer.price : 0,
    mode: offer.priceMode,
    lines: own.isNotEmpty || offer.hasPrice
        ? own
        : <QuotePriceLine>[for (final String name in kFirstLineNames) QuotePriceLine(label: name, amount: 0)],
    startsOn: offer.startsOn,
    endsOn: offer.endsOn,
    stages: offer.proposedStages,
  );
}

/// What «تحديد السعر» sends for [v] over [offer].
///
///  * The price (with its mode and its parts) only where the price is owed.
///  * The dates only where they are owed.
///  * The milestones: where the price is owed, the sheet's list is the split (even an empty one, over milestones the offer has:
///    it takes them away); where the price STANDS, the offer's OWN milestones (the same keys, each at its current amount, name,
///    note and length), with only the end date new. Anything else is `stages_changed` (B4a, review HIGH-2). An offer with no
///    milestones sends none.
OfferPriceDraft setPriceDraftOf(QuoteSheetValues v, ServiceApplication offer) {
  final SetPriceNeeds needs = SetPriceNeeds.of(offer);
  List<ProposedStage>? stages;
  if (needs.price) {
    if (v.stages.isNotEmpty || offer.isStaged) stages = stagesByEnd(v.stages);
  } else if (offer.isStaged) {
    final Map<String, String> ends = <String, String>{for (final ProposedStage s in v.stages) s.id: s.endsOn};
    stages = <ProposedStage>[
      for (final ProposedStage s in offer.proposedStages)
        ProposedStage(
          id: s.id,
          title: s.title,
          amount: s.amount,
          durationDays: s.durationDays,
          note: s.note,
          endsOn: needs.period ? (ends[s.id] ?? '') : s.endsOn,
        ),
    ];
  }
  return OfferPriceDraft(
    price: needs.price ? v.price : null,
    priceMode: needs.price ? v.mode : null,
    priceLines: needs.price && v.pricedLines.isNotEmpty ? v.pricedLines : null,
    startsOn: needs.period ? v.startsOn : null,
    endsOn: needs.period ? v.endsOn : null,
    stages: stages,
  );
}

/// The line in the pseudo-step's place while a counter holds the price owed ([SetPriceNeeds.held]); null otherwise.
String? setPriceHoldLine(ServiceApplication offer) => SetPriceNeeds.of(offer).held ? kSetPriceAnswerFirstLine : null;

/// How many «حدد السعر» steps the offer carries.
int pricedStepCount(ServiceApplication offer) =>
    offer.changes.where((OfferChange c) => c.kind == OfferChangeKind.priced).length;

/// Whether a freshly read [fresh] offer shows what «تحديد السعر» sent (the door never answered): a `priced` step beyond the
/// [opened] the sheet opened on, or every dimension that was owed now there as it was sent.
bool setPriceSentEvidence(ServiceApplication fresh, {required SetPriceNeeds needs, required int opened, required OfferPriceDraft sent}) {
  if (pricedStepCount(fresh) > opened) return true;
  if (!needs.any) return false;
  final bool priceThere = !needs.price || (fresh.hasPrice && fresh.price == sent.price);
  final bool periodThere = !needs.period || (fresh.hasPeriod && fresh.startsOn == sent.startsOn && fresh.endsOn == sent.endsOn);
  return priceThere && periodThere;
}

/// The end dates a milestone can start from when the offer only had LENGTHS (an offer from before the period, 0501): each
/// milestone with no end date ends the day its own length runs out, counted from [startsOn], never past [endsOn], and never on a
/// day another milestone ends (the server wants distinct ends). A starting suggestion: the contractor edits it. A milestone with
/// an end already, or with no length, is left as it is, and so is the whole list when the period is not complete.
List<ProposedStage> layoutStageEnds(List<ProposedStage> stages, {required String startsOn, required String endsOn}) {
  if (startsOn.isEmpty || endsOn.isEmpty || endsOn.compareTo(startsOn) < 0) return stages;
  final Set<String> taken = <String>{for (final ProposedStage s in stages) if (s.hasEnd) s.endsOn};
  String cursor = quoteDayPlus(startsOn, -1);
  final List<ProposedStage> out = <ProposedStage>[];
  for (final ProposedStage s in stages) {
    if (s.hasEnd) {
      cursor = s.endsOn.compareTo(cursor) > 0 ? s.endsOn : cursor;
      out.add(s);
      continue;
    }
    if (s.durationDays <= 0) {
      out.add(s);
      continue;
    }
    String end = quoteDayPlus(cursor, s.durationDays);
    if (end.compareTo(endsOn) > 0) end = endsOn;
    while (taken.contains(end) && end.compareTo(startsOn) > 0) {
      end = quoteDayPlus(end, -1);
    }
    if (taken.contains(end)) {
      out.add(s);
      continue;
    }
    taken.add(end);
    cursor = end;
    out.add(ProposedStage(
        id: s.id, title: s.title, amount: s.amount, durationDays: s.durationDays, note: s.note, endsOn: end));
  }
  return out;
}
