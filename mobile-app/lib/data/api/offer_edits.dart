// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/offer_change_model.dart';
import '../models/service_application_model.dart';

/// A milestone's new amount, by its key: the one thing a round or the re-split ever writes to a milestone (0512): a title, a
/// date or a note is never sent with it.
typedef StageAmount = ({String stageKey, num amount});

/// What «حدد السعر» sends (0513, `POST /requests/:id/applications/me/price`): every field the offer is still missing, in one
/// call. A field left null is not sent. A value the offer already has is never sent: the door answers `already_priced`, and
/// where the price stands, [stages] must be THE OFFER'S OWN milestones (the same keys, each at its current amount) with only
/// the end dates new.
class OfferPriceDraft {
  const OfferPriceDraft({this.price, this.priceMode, this.priceLines, this.startsOn, this.endsOn, this.stages});

  final num? price;
  final QuotePriceMode? priceMode;
  final List<QuotePriceLine>? priceLines;

  /// Riyadh calendar days, `YYYY-MM-DD`, both or neither.
  final String? startsOn;
  final String? endsOn;
  final List<ProposedStage>? stages;
}

/// What «تحديث التفاصيل» sends (0513, `PATCH …/me/details`): only what changed. NO start date, NO amount, NO price (the start
/// date is the schedule's, push 4b). [stageTitles] is the offer's WHOLE key set, [lineLabels] its whole set of places, 1-based.
class OfferDetailsDraft {
  const OfferDetailsDraft({this.message, this.warranty, this.stageTitles, this.lineLabels});

  /// The new message, at most 500 code points, at least 10 after the trim.
  final String? message;

  /// The new warranty, at most 120; '' clears it.
  final String? warranty;
  final List<({String stageKey, String title})>? stageTitles;
  final List<({int ordinal, String label})>? lineLabels;

  bool get isEmpty => message == null && warranty == null && stageTitles == null && lineLabels == null;
}

/// The three doors that change an offer outside the price talk (B4a, 0513): «حدد السعر», «تحديث التفاصيل» and the one amounts-only
/// re-split of an agreed offer. Each answers the offer's whole list of steps after the write. `QuotesApi` implements it; a seam,
/// so a test hands the cubit a store of its own. A refusal is the API's, by name.
abstract class OfferEdits {
  Future<List<OfferChange>> setPrice(AskedService project, OfferPriceDraft draft);

  Future<List<OfferChange>> setDetails(AskedService project, OfferDetailsDraft draft);

  /// The agreed offer's milestones (and, in parts mode, its parts) laid out at the agreed price, by key and by place: once.
  Future<List<OfferChange>> resplit(AskedService project, {List<StageAmount>? stageAmounts, List<num>? lineAmounts});
}
