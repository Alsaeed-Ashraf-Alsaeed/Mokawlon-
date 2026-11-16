// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/my_offer.dart';
import '../models/service_application_model.dart';
import 'page.dart';

/// A contractor's OWN quotes (H5-1b-3): read one, file it or file it again, list them all
/// («عروضي»), and take one back. `QuotesApi` implements it against the API (D12, D13, D19, D14),
/// and answers the customer's side, `CustomerQuotes`, too. A seam, so a test hands the cubit a
/// store of its own.
///
/// WHAT A FILING SETS OFF belongs to whoever keeps the quote (rev, H5-0b-2c): the API tells the
/// project's customer of a new quote itself (0307, 0308) and keeps the contractor's
/// «يرد عادةً خلال» (0040), so the cubit does neither.
///
/// «عروضي» (D19) lists the caller's own offers whoever posted the project: an offer carries no
/// phone to leave out a blocked customer's by. The list is the contractor's own record, so nothing
/// is disclosed; the block clause the board has (D1) can join D19 when it is wanted (rev,
/// H5-1b-3b).
/// D19's page: the rows, and on the first page how many of the caller's offers each chip holds.
class OffersPage extends QueryPage {
  const OffersPage(super.rows, {required super.exhausted, this.counts});

  /// Every chip's count over every offer of the caller's, or null on a later page.
  final OfferCounts? counts;
}

abstract class ContractorQuotes {
  /// The caller's own quote on [project], or null when they have none — or the project is not there
  /// to ask about, the same answer. The API knows the caller from the bearer; [contractorPhone] is
  /// not sent, only stamped on the quote it answers.
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone});

  /// Files [application] on [project], or files it again: true when it is new. A refusal is the
  /// API's to raise, by name (`ApiException`).
  Future<bool> fileQuote(AskedService project, ServiceApplication application);

  /// One page of the caller's own offers across every project, under the chip [filter] and in the
  /// order [sort] (newest first by default); [reset] starts from the top. The API narrows and orders
  /// itself (D19 `filter`, `sort`), its rows carry the project's address (`projectApiId`) and their
  /// chip (`chip`), and its first page, an [OffersPage], how many offers each chip holds.
  Future<QueryPage> fetchMyOffers({
    required String contractorPhone,
    bool reset = false,
    OfferFilter filter = OfferFilter.all,
    OfferSort sort = OfferSort.latest,
  });

  /// Takes the caller's undecided quote back. The API's refusal is by name — a quote the customer
  /// has decided on, or one withdrawn too often inside the hour (0307) — and the API tells the
  /// customer itself (0307, 0308).
  Future<void> withdrawOffer(MyOffer offer);
}
