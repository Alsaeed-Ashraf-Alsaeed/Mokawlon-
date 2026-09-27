// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/my_offer.dart';
import '../models/service_application_model.dart';
import 'page.dart';

/// A contractor's OWN quotes, whichever store keeps them (H5-1b-3): read one, file it or file it
/// again, list them all («عروضي»), and take one back. `UsersFirestore` implements it today;
/// `QuotesApi` against the API (D12, D13, D19, D14); a build chooses by `ApiConfig.enabled`. The
/// customer's side is `CustomerQuotes`; on each build one store answers both.
///
/// WHAT A STORE DOES BESIDES THE WRITE is asked of the store, never of the build (rev, H5-0b-2c):
/// what a filing sets off belongs to whoever keeps the quote.
///
/// WHERE THE TWO DIFFER, ON PURPOSE: «عروضي» on Firestore leaves out the offers on projects of a
/// customer the contractor has blocked (by the customer's phone, which a Firestore offer carries);
/// D19 lists the caller's own offers whoever posted the project, and an API offer carries no phone
/// to filter by. The list is the contractor's own record, so nothing is disclosed; the block clause
/// the board has (D1) can join D19 when it is wanted (rev, H5-1b-3b).
abstract class ContractorQuotes {
  /// Whether the store tells the project's customer of a NEW quote itself. The API does, in the
  /// save's own transaction (0307, 0308); on Firestore the phone writes the notice. The cubit
  /// writes it only when the store does not, so the customer is told once, not twice.
  bool get tellsTheCustomer;

  /// Whether the store keeps the contractor's «يرد عادةً خلال» itself. The API does (the insert's
  /// trigger, 0040); on Firestore the cubit folds a first quote's answer time in.
  bool get timesTheResponse;

  /// Whether this store's rounds and site visits are wired in this build — both stores' are now
  /// (the API's through D15 and D17, H5-1d; `QuoteNegotiation`). A page asks rather than assumes,
  /// so a store that cannot negotiate is offered no round or visit to aim elsewhere.
  bool get negotiates;

  /// The caller's own quote on [project], or null when they have none — or the project is not there
  /// to ask about, the same answer. [contractorPhone] names the quote on Firestore; the API knows
  /// the caller from the bearer.
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone});

  /// Files [application] on [project], or files it again: true when it is new. A refusal is the
  /// store's to raise — the API's by name (`ApiException`), Firestore's as it always has.
  Future<bool> fileQuote(AskedService project, ServiceApplication application);

  /// One page of the caller's own offers across every project, newest first; [reset] starts from
  /// the top. The API narrows to [filter] itself (D19 `status`) and its rows carry the project's
  /// address (`projectApiId`); Firestore answers every offer, with its path, and the cubit narrows.
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all});

  /// Takes the caller's undecided quote back. The API's refusal is by name — a quote the customer
  /// has decided on, or one withdrawn too often inside the hour (0307) — and the API tells the
  /// customer itself ([tellsTheCustomer]).
  Future<void> withdrawOffer(MyOffer offer);
}
