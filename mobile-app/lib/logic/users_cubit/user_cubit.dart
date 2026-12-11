// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:io';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/page.dart' show PageCursor, PageRow, QueryPage;
import 'package:real_state/data/api/secure_token_store.dart';
import 'package:real_state/data/api/contractors_api.dart';
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/api/ideas_api.dart';
import 'package:real_state/data/api/ideas_reads.dart';
import 'package:real_state/data/api/own_advert.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/offer_edits.dart';
import 'package:real_state/data/api/quote_failure.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/api/schedule_moves.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/quotes_api.dart';
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/api/reviews_api.dart';
import 'package:http/http.dart' as http;
import 'package:real_state/data/api/photo_copy.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/portfolio_api.dart';
import 'package:real_state/data/api/requests_api.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/api/requests_writes.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/api/uploads_api.dart';
import 'package:real_state/data/api/verification_api.dart';
import 'package:real_state/data/arabic_text.dart';
import 'package:real_state/data/text_cut.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/offer_change_model.dart';
import 'package:real_state/data/models/schedule_round_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/models/verification.dart';

import 'package:flutter/material.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';
import 'package:image_picker/image_picker.dart';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/data/models/idea_model.dart';

import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/users_cubit/rated_filter.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/shared.dart';

import '../../data.dart';

import '../../data/models/asked_service_model.dart';
import '../../data/models/company_model.dart';
import '../../data/models/rate__model.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../main.dart';
import '../../data/posted_since.dart';

class UsersCubit extends Cubit<UserStates> {
  /// The home sections' lists as last emitted, whatever this cubit emitted since (STRIP-HELD): the
  /// requests carousel, the ideas carousel and the rated contractors. This cubit's state is whichever
  /// of its many reads and actions answered last. The home feed is a plain ListView, so a section
  /// scrolled away is disposed, and one built again drew from that state: a skeleton, or nothing,
  /// until its list was read again. Each section draws its list from here instead. Null until the
  /// first is emitted.
  CustomersAskedServices? get heldRequests => _heldRequests;
  CustomersAskedServices? _heldRequests;
  IdeasStates? get heldIdeas => _heldIdeas;
  IdeasStates? _heldIdeas;
  WorkersByRatingStates? get heldRated => _heldRated;
  WorkersByRatingStates? _heldRated;

  /// «الأفضل تقييمًا» under a filter as last emitted, for the same reason: the page switches between the whole list and
  /// a filtered one between two frames, and the filtered list's states answer while the other list's builder still
  /// listens. Null while no filter is held ([resetRatedFiltered]).
  RatedFilteredStates? get heldRatedFiltered => _heldRatedFiltered;
  RatedFilteredStates? _heldRatedFiltered;

  @override
  void emit(UserStates state) {
    if (state is CustomersAskedServices) {
      _heldRequests = state;
    } else if (state is IdeasStates) {
      _heldIdeas = state;
    } else if (state is WorkersByRatingStates) {
      _heldRated = state;
    } else if (state is RatedFilteredStates) {
      _heldRatedFiltered = state;
    }
    super.emit(state);
  }

  UsersCubit() : super(UserInitialStates()) {
    BlockedUsers.instance.serverListChanged.addListener(_onServerListChanged);
  }

  @override
  Future<void> close() {
    BlockedUsers.instance.serverListChanged.removeListener(_onServerListChanged);
    return super.close();
  }
  /// The directory feed: the API's C1. A test sets [contractorsReads] BEFORE the first feed call —
  /// each store here is built once, on first use, because tests inject after construction.
  ContractorsReads? contractorsReads;
  ContractorsReads? _readsChosen;
  ContractorsReads get _reads => _readsChosen ??= contractorsReads ?? ContractorsApi.fromEnvironment();

  /// The ideas gallery (C7), built as the directory is.
  IdeasReads? ideasReads;
  IdeasReads? _ideasChosen;
  IdeasReads get _ideas => _ideasChosen ??= ideasReads ?? IdeasApi.fromEnvironment();
  UserModel? currentUserModel;

  /// Where a picked public photo goes (H4c-2): the API's U1/U2, built as the directory is.
  PhotoUploads? photoUploads;
  PhotoUploads? _uploadsChosen;
  PhotoUploads get _uploads => _uploadsChosen ??=
      photoUploads ?? ApiPhotoUploads(UploadsApi(ApiClient.fromEnvironment(tokens: SecureTokenStore())));

  /// The contractor's own past work (owner, 3 Nov): GET /me/portfolio, B4 and B5.
  PortfolioStore? portfolioStore;
  PortfolioStore? _portfolioChosen;
  PortfolioStore get _portfolio => _portfolioChosen ??= portfolioStore ?? PortfolioApi.fromEnvironment();

  /// The signed-in contractor's projects as last read, or null before the first read — and for
  /// any account but the one they were read for, so «حسابي» never counts another's.
  List<PortfolioEntry>? get myPortfolio =>
      _portfolioOf != null && _portfolioOf == currentUserModel?.apiId ? _myPortfolio : null;
  List<PortfolioEntry> _myPortfolio = const <PortfolioEntry>[];
  String? _portfolioOf;

  /// Where a customer's project is written, and their own projects read (H4g-2): the API's
  /// D3/D4 and D9/D10, built as the directory is.
  RequestsWrites? requestsWrites;
  RequestsOwnerReads? requestsOwner;
  RequestsWrites? _requestsWritesChosen;
  RequestsOwnerReads? _requestsOwnerChosen;
  RequestsWrites get _requests => _requestsWritesChosen ??= requestsWrites ?? RequestsWritesApi.fromEnvironment();
  RequestsOwnerReads get _mine => _requestsOwnerChosen ??= requestsOwner ?? RequestsOwnerApi.fromEnvironment();

  /// Whether a request a public page shows is the viewer's own, where its row cannot say (D10's 404 for a
  /// stranger's: OwnAdvertCheck.request). Built as the stores above are.
  OwnAdvertCheck? ownAdvert;
  OwnAdvertCheck? _ownAdvertChosen;
  OwnAdvertCheck get _ownAdvert => _ownAdvertChosen ??= ownAdvert ?? OwnAdvertCheck.fromEnvironment();

  /// A contractor's own quote (H5-1b-3): the API's D12/D13, built as the directory is. What a
  /// filing sets off besides the write is asked of the store (`ContractorQuotes`).
  ContractorQuotes? contractorQuotes;
  ContractorQuotes? _quotesChosen;
  ContractorQuotes get _quotes => _quotesChosen ??= contractorQuotes ?? _quotesApi;

  /// The customer's side of the quotes on their own project (H5-1b-3): the API's D11/D16, the same
  /// one store as [contractorQuotes].
  CustomerQuotes? customerQuotes;
  CustomerQuotes? _customerQuotesChosen;
  CustomerQuotes get _customerQuotes => _customerQuotesChosen ??= customerQuotes ?? _quotesApi;

  /// One `QuotesApi` for both sides of the quotes, made on first use.
  QuotesApi? _quotesApiMade;
  QuotesApi get _quotesApi => _quotesApiMade ??= QuotesApi.fromEnvironment();

  /// A quote's negotiation (H5-1d): the API's D15/D17 — the same one store as both sides of the
  /// quote.
  QuoteNegotiation? quoteNegotiation;
  QuoteNegotiation? _negotiationChosen;
  QuoteNegotiation get _negotiation => _negotiationChosen ??= quoteNegotiation ?? _quotesApi;

  /// The offer's other doors (0513): «حدد السعر», «تحديث التفاصيل» and the re-split — the same one store as the quote seams.
  OfferEdits? offerEdits;
  OfferEdits? _offerEditsChosen;
  OfferEdits get _offerEdits => _offerEditsChosen ??= offerEdits ?? _quotesApi;

  /// The offer's schedule talk, «موعد جديد» (0514): the same one store as the quote seams.
  ScheduleMoves? scheduleMoves;
  ScheduleMoves? _scheduleMovesChosen;
  ScheduleMoves get _scheduleMoves => _scheduleMovesChosen ??= scheduleMoves ?? _quotesApi;

  /// Why the last round was refused, as its sentence — set by [fileQuoteRound] when it answers
  /// null for a refusal the store named (the API's: a full negotiation, nothing to accept, a quote
  /// no longer undecided). Null when the refusal named nothing. The same for the offer's other doors
  /// ([setOfferPrice], [setOfferDetails], [resplitOffer]).
  String? lastQuoteFailure;

  /// The last refusal of any write on an offer, as [lastQuoteFailure]'s sentence AND the status, code and reason it came with
  /// (a 409: the offer moved under the page, so the page reads again; a 429: a meter, so it never does; status 0: no answer, so
  /// the write may have landed). Set together with [lastQuoteFailure], and null together with it when a write starts. Null as
  /// well when the failure was not the API's (a refusal of the cubit's own, nothing sent).
  QuoteFailure? lastQuoteFailureDetail;

  /// The last refusal each offer door gave, by door and offer, so a sheet reopened over the same state with the same body does not
  /// offer the send that was just refused (offrw B2, APP-RE-STUCK). Lives with the cubit: a session's memory, never stored.
  final OfferRefusalMemory offerRefusals = OfferRefusalMemory();

  /// The public projects board (H5-0b): the API's D1/D2, built as the directory is.
  RequestsReads? requestsReads;
  RequestsReads? _requestsReadsChosen;
  RequestsReads get _board => _requestsReadsChosen ??= requestsReads ?? RequestsApi.fromEnvironment();

  /// Why the last project write was refused, as the token `writeFailureText`
  /// words — the server's `reason` or `code`. Set by each project write that
  /// answers false — the edit, the details' edit, open or closed, the
  /// completion, the withdrawal — so the page can say why rather than only that.
  String? lastRequestFailure;

  /// The last project EDIT's refusal whole, beside [lastRequestFailure]'s token: the form draws each
  /// field the server named (a 400's `issues`, a 409's `field`) on that field (owner, 15 Nov 2026).
  ApiException? lastRequestError;

  /// A project's `date` as an instant, whichever shape it arrived in — the
  /// phone's local `DateTime.toString()` or the server's ISO `postedAt` — and
  /// the epoch for anything unparseable, so it sorts last rather than throwing.
  @visibleForTesting
  static DateTime postedInstant(String raw) => DateTime.tryParse(raw.trim()) ?? DateTime.fromMillisecondsSinceEpoch(0);

  /// One of my projects by the API's id, whole — a notification's deep link to a
  /// project of mine that the board does not serve (pending, refused, closed) (P-31).
  /// Null when it is not mine, or could not be read.
  Future<AskedService?> mineDetailById(String id) async {
    final UserModel? me = currentUserModel;
    if (me == null || id.isEmpty) return null;
    try {
      return await _mine.fetchMineDetail(phone: me.phone, id: id);
    } catch (e, s) {
      _logError('mineDetailById', e, s);
      return null;
    }
  }

  /// One of my projects, whole, for the edit form (H4g-2): with the uploads
  /// behind both galleries and the fields the form does not show. Null when it
  /// is not mine, or could not be read — the page says so and does not open a
  /// form that would save a wipe.
  Future<AskedService?> mineDetail(AskedService request) async {
    final UserModel? me = currentUserModel;
    if (me == null) return null;
    try {
      return await _mine.fetchMineDetail(
        phone: me.phone,
        id: request.apiId.isNotEmpty ? request.apiId : request.date,
      );
    } catch (e, s) {
      _logError('mineDetail', e, s);
      return null;
    }
  }

  /// The project page's review of the hired contractor (H6): the API's F1/F2. Which quotes it can
  /// address is the store's answer (`ProjectReviews.canAddress`).
  ProjectReviews? projectReviews;
  ProjectReviews? _projectReviewsChosen;
  ProjectReviews get _projectReviews => _projectReviewsChosen ??= projectReviews ?? _reviewsApi;

  /// One `ReviewsApi` for both review seams, made on first use.
  ReviewsApi? _reviewsApiMade;
  ReviewsApi get _reviewsApi => _reviewsApiMade ??= ReviewsApi.fromEnvironment();

  /// The profile page's review of a contractor (H6-2): B7 and F1 by the contractor's account.
  ContractorReviews? contractorReviews;
  ContractorReviews? _contractorReviewsChosen;
  ContractorReviews get _contractorReviews => _contractorReviewsChosen ??= contractorReviews ?? _reviewsApi;

  /// The project page's review of the CUSTOMER by the contractor they hired (C2): F5 and F4, by
  /// the project alone.
  PartyReviews? partyReviews;
  PartyReviews? _partyReviewsChosen;
  PartyReviews get _partyReviews => _partyReviewsChosen ??= partyReviews ?? _reviewsApi;

  /// The project page's «عرض المزيد» under its customer's ratings as a customer (0391): G2's list.
  PosterReviewsReads? posterReviewsReads;
  PosterReviewsReads? _posterReviewsChosen;
  PosterReviewsReads get _posterReviews => _posterReviewsChosen ??= posterReviewsReads ?? _reviewsApi;

  /// Every store above, chosen, by the field a test hands one in through — for the tests that pin
  /// each choice. Reading it makes every choice, as first use would.
  @visibleForTesting
  Map<String, Object> get chosenStores => <String, Object>{
        'contractorsReads': _reads,
        'ideasReads': _ideas,
        'photoUploads': _uploads,
        'requestsWrites': _requests,
        'requestsOwner': _mine,
        'requestsReads': _board,
        'contractorQuotes': _quotes,
        'customerQuotes': _customerQuotes,
        'quoteNegotiation': _negotiation,
        'offerEdits': _offerEdits,
        'projectReviews': _projectReviews,
        'contractorReviews': _contractorReviews,
        'partyReviews': _partyReviews,
        'posterReviewsReads': _posterReviews,
        'verification': _verificationStore,
        'ownAdvert': _ownAdvert,
      };

  /// Whether the review store can ask about [contractor] yet — by account. The profile page asks
  /// for the standing only once it can.
  bool canAskHire(UserModel contractor) => _contractorReviews.canAsk(contractor);

  /// Where the signed-in customer stands with [contractor] — hired for which project, reviewed it,
  /// the work still under way — or `null` when they never hired them, or on any failure: an
  /// unanswered question offers nothing, never a review the store would refuse.
  Future<HireStanding?> loadHireStanding(UserModel contractor) async {
    try {
      return await _contractorReviews.standingWith(contractor);
    } catch (e, s) {
      _logError('loadHireStanding', e, s);
      return null;
    }
  }

  /// The same question asked again by a page already showing an answer: a failure THROWS here, so the page keeps the
  /// standing it drew rather than reading a network failure as «never hired» and taking a due review's button away.
  Future<HireStanding?> readHireStanding(UserModel contractor) => _contractorReviews.standingWith(contractor);

  /// Writes the customer's review of [contractor] for [standing]'s project and returns it as the
  /// store serves it back. Throws `AlreadyReviewedException` for `already_reviewed`; the API's
  /// other refusals arrive as the `ApiException` itself, for the page to word (as [reviewQuote]).
  Future<RateModel> reviewContractor(UserModel contractor, HireStanding standing, RateModel review) =>
      _contractorReviews.reviewContractor(contractor, standing, review);

  /// Whether the review store can address [quote]'s contractor — by account — so the page offers
  /// the review only where it can be written.
  bool canReviewQuote(ServiceApplication quote) => _projectReviews.canAddress(quote);

  /// Where the signed-in customer stands on reviewing [quote]'s contractor for [project] — written,
  /// and may write (F2's two answers on the API).
  Future<ReviewStanding> reviewStandingOn(AskedService project, ServiceApplication quote) =>
      _projectReviews.standingOn(project, quote);

  /// Writes the customer's review of [quote]'s contractor for [project] (F1). Throws
  /// `AlreadyReviewedException` as the store names it. The API's other refusals — no hire on this
  /// project — arrive as the `ApiException` itself, which the page words through `apiMessage`.
  Future<void> reviewQuote(AskedService project, ServiceApplication quote, RateModel review) =>
      _projectReviews.review(project, quote, review);

  /// Where the signed-in contractor stands on reviewing the customer who hired them for [project]
  /// — written, and may write (F5's two answers on the API). Throws the store's refusal.
  Future<ReviewStanding> partyReviewStanding(AskedService project) => _partyReviews.partyStanding(project);

  /// The next page of [project]'s customer's ratings as a customer after [cursor] (G2's list) —
  /// null when the project is no longer shown. Throws the store's refusal.
  Future<PosterReviewsPage?> loadPosterReviews(AskedService project, String cursor) =>
      _posterReviews.posterReviewsAfter(project, cursor);

  /// Writes the signed-in contractor's review of the customer who hired them for [project] (F4).
  /// Throws `AlreadyReviewedException` as the store names it; the API's other refusals arrive as the
  /// `ApiException` itself, which the page words through `apiMessage`.
  Future<void> reviewParty(AskedService project, RateModel review) => _partyReviews.reviewParty(project, review);

  /// Phone number of the signed-in user, or `''` for a guest.
  ///
  /// Not `late`: guests never pass through [getCurrentUserData], so a `late`
  /// field made every guest-triggered action throw `LateInitializationError`.
  String phone = '';

  List<UserModel> workers = [];
  List<UserModel> workersByRating = [];
  List<AskedService> askedServices = [];

  /// How long a loaded first page is reused before it is re-read.
  ///
  /// The home screen fires asked services + top-rated workers on every
  /// entry; without this, walking back to home re-read all of them (and their
  /// aggregations) from the server every single time.
  static const Duration cacheTtl = Duration(minutes: 5);

  final Map<String, DateTime> _loadedAt = <String, DateTime>{};
  final Map<String, bool> _completedByKey = <String, bool>{};

  /// Loads currently running, keyed the same way as [_loadedAt].
  ///
  /// Scroll listeners fire repeatedly while a fetch is in flight, so a second
  /// request for the same key must not issue a second query. It used to return
  /// immediately, which stopped the duplicate query but also silently threw the
  /// request away: a pull-to-refresh landing while a load-more was in flight
  /// did nothing, and `Future.wait` over several paginations resolved before
  /// the work had actually finished, so the refresh spinner stopped early.
  ///
  /// Callers now wait for the running load and then re-evaluate. A duplicate
  /// scroll request finds the freshness guard satisfied and returns without
  /// querying; a refresh (`reset: true`) skips that guard and goes to the
  /// network, which is what was asked for.
  ///
  /// Guarded per list *family* ('workers', 'ideas', ...), not per cache key:
  /// every filter of a family appends into one shared list, so two filters
  /// loading concurrently is exactly the corruption this map exists to stop.
  /// Keyed by filter it could not see it — a filter flip while page 2 of the
  /// old filter was in flight let the old response `addAll` into the freshly
  /// cleared list and render under the new filter's label. The freshness and
  /// completion maps stay keyed by the full filter key; only the mutual
  /// exclusion is family-wide.
  final Map<String, Completer<void>> _inFlight = <String, Completer<void>>{};

  String? _workersKey;

  /// The directory's filter as [_workersKey] names it, to read it again by.
  String? _workersService;
  String? _workersCity;
  static const String _ratingsKey = 'workersByRating';
  static const String _askedServicesKey = 'askedServices';

  /// Waits out every load already running for [key].
  ///
  /// A loop rather than a single await: two callers can be parked on the same
  /// completer, and the first one released may start a fresh load that the
  /// second still has to wait behind.
  Future<void> _awaitInFlight(String key) async {
    while (_inFlight[key] != null) {
      await _inFlight[key]!.future;
    }
  }

  /// Registers a load against [key] for the duration of [body].
  Future<void> _runGuarded(String key, Future<void> Function() body) async {
    final Completer<void> completer = Completer<void>();
    _inFlight[key] = completer;
    try {
      await body();
    } finally {
      _inFlight.remove(key);
      completer.complete();
    }
  }

  bool _isFresh(String key) {
    final DateTime? loadedAt = _loadedAt[key];
    return loadedAt != null && DateTime.now().difference(loadedAt) < cacheTtl;
  }

  void _markLoaded(String key, {required bool completed}) {
    _loadedAt[key] = DateTime.now();
    _completedByKey[key] = completed;
  }

  bool _completedFor(String key) => _completedByKey[key] ?? false;

  /// Every emit in this cubit goes through here.
  ///
  /// The cubit is app-scoped and closed by `Phoenix.rebirth` on sign-out and
  /// account deletion — while its paginations are still awaiting the network.
  /// An `emit` after `close` throws `StateError` out of an async continuation
  /// nobody is catching. Every sibling cubit already guards this way
  /// (`NotificationsCubit._safeEmit`, `ChatCubit._safeEmit`); this one had
  /// fifty-eight unguarded emits.
  void _safeEmit(UserStates next) {
    if (!isClosed) emit(next);
  }

  /// Turns an exception into a short, stable identifier for the UI.
  ///
  /// The API's refusals surface their name — the `reason` a conflict carries,
  /// else the code — so the UI can map them to copy (`kApiMessages`); anything
  /// else falls back to the exception text.
  static String _describeError(Object error) {
    // The server's refusal by its name (H4g-2): the `reason` a conflict
    // carries (`unknown_trade`, `duplicate_request`) or else the code — what
    // `kApiMessages` keys on, as the other cubits describe it.
    if (error is ApiException) return error.reason ?? error.code;
    return error.toString();
  }

  /// [lastRequestFailure]'s token: [_describeError]'s, which the pages word through
  /// `writeFailureText`.
  static String _failureToken(Object error) => _describeError(error);

  static void _logError(String operation, Object error, StackTrace stackTrace) {
    debugPrint('UsersCubit.$operation failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }

  /// The signed-in account's own profile (55b): B1 to read it, and B2, B3 and the photo's
  /// route for the profile's edits. A test sets it before the first call.
  MeApi? meApi;
  MeApi get _meApi => meApi ??= MeApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  /// The catalogues an edit resolves the picker's words through — B2 takes a city by id, B3
  /// trades by id. A test sets them before the first edit.
  PlacesApi? placesApi;
  TradesApi? tradesApi;
  PlacesApi get _places => placesApi ??= PlacesApi.shared();
  TradesApi get _trades => tradesApi ??= TradesApi.shared();

  /// An edit's answer is the account as the server now holds it, so every field the answer
  /// carries is taken from it, never from what was sent — the ones the edit did not name
  /// included. A write can move them: a rename un-verifies a verified contractor (0110,
  /// Decision Y), and the page kept «توثيق الحساب: موثق» while customers already saw no
  /// badge (rev22, API-ONLY W-2). Kept from the held model: the identity it was loaded as,
  /// and P2's rejection note, which `/me` does not carry, only while the status it explains
  /// stands. Taken in place, so a screen holding this model sees the change.
  void _adopt(UserModel answer) {
    _meEdits++;
    final UserModel? me = currentUserModel;
    if (me == null) {
      currentUserModel = answer;
    } else {
      _takeInto(me, answer);
    }
    _safeEmit(UserDataStates(userModel: currentUserModel!));
  }

  /// The fields of the account a write or a decision can move, taken from [answer] into [me] in place
  /// ([_adopt], [readMeAgain]); P2's rejection note goes when the status it explains does.
  static void _takeInto(UserModel me, UserModel answer) {
    if (me.verificationStatus != answer.verificationStatus) me.verificationNote = '';
    me
      ..name = answer.name
      ..slug = answer.slug
      ..location = answer.location
      ..imageUrl = answer.imageUrl
      ..aboutMe = answer.aboutMe
      ..services = answer.services
      ..hourlyRate = answer.hourlyRate
      ..isAvailable = answer.isAvailable
      ..commulativeRating = answer.commulativeRating
      ..ratingCount = answer.ratingCount
      ..verificationStatus = answer.verificationStatus
      ..verifiedAt = answer.verifiedAt
      ..nafathVerified = answer.nafathVerified
      // «فال» is the account's too (0484, `/me`'s `falVerified`): left out, a merged account kept the FAL flag it first read, so a licence
      // granted or lapsed afterwards never moved the header's seal or the verification card's heading.
      ..falVerified = answer.falVerified;
  }

  /// How many answers to the account's own writes have been taken into [currentUserModel]: each edit's
  /// ([_adopt]) and the verification's ask ([_askToBeVerified], [_adoptVerified]). [readMeAgain] holds it
  /// across its read, because B1 may have answered before such a write and would undo it on screen.
  int _meEdits = 0;

  /// «حسابي» read again, quietly (the owner, 12 Nov 2026: «every push FCM notification should refresh its
  /// relevant page»): B1, when the tab is shown again or a push is heard while it is on screen, so a
  /// verification decided, a rating given or a job counted shows without restarting the app. Taken in place
  /// like an edit's answer, so a screen holding the model sees it, with the two B1 carries that an edit has
  /// no reason to move: the ratings and the jobs done. B1 is also the moderator's standing, as at every load.
  /// Dropped whole when a write's answer was taken while it was out: the account it read may be older than
  /// that write. A guest reads nothing. Throws what B1 throws, and the tab keeps what it showed.
  Future<void> readMeAgain() async {
    if (isGuestUser || phone.isEmpty) return;
    final int edits = _meEdits;
    final ({UserModel user, bool listed, bool elevated}) me = await _meApi.meAndStanding();
    if (edits != _meEdits) return;
    ModeratorSession.instance.standing(listed: me.listed, elevated: me.elevated);
    final UserModel? held = currentUserModel;
    if (held == null) {
      // The launch's read failed and the tab shows its retry card: this read is the account's first.
      currentUserModel = me.user;
    } else {
      _takeInto(held, me.user);
      held
        ..ratings = me.user.ratings
        ..jobsDoneCount = me.user.jobsDoneCount;
    }
    await _readRejectionNote(currentUserModel!);
    _safeEmit(UserDataStates(userModel: currentUserModel!));
  }

  /// A contractor's own verification (V1): the private upload and P1 to ask, P2 for a rejection's
  /// note. Built once, on first use, like [contractorsReads].
  VerificationApi? verificationApi;
  VerificationApi? _verificationChosen;
  VerificationApi get _verificationStore =>
      verificationApi ?? (_verificationChosen ??= VerificationApi.fromEnvironment());

  /// The profile read (B1) while it is out, for a notification's place to wait for ([profileRead]).
  Future<UserModel?>? _meRead;

  /// Done once the profile read that is out answers, or fails, or after [within] — at once when none is out, or the
  /// profile is already in. A notification's place reads through the profile (the reader's own project, an own list,
  /// ratings, a moderator's queue), and a tap can come before the launch's read answers: a launch tap is routed 340 ms
  /// after the home shell starts it, and such a place said «لم يعد هذا العنصر متاحًا» when it was there (e2e D1, 16 Nov
  /// 2026). Never throws.
  Future<void> profileRead({Duration within = const Duration(seconds: 8)}) async {
    final Future<UserModel?>? out = _meRead;
    if (out == null || currentUserModel != null) return;
    try {
      await out.timeout(within);
    } catch (_) {
      // Failed or not in time: the place is read without it, and says what it cannot open.
    }
  }

  /// A profile read out, as [getCurrentUserData] leaves one, for the tests of [profileRead]'s waiters.
  @visibleForTesting
  set profileReadOutForTesting(Future<UserModel?>? read) => _meRead = read;

  Future<UserModel?> getCurrentUserData(phone) {
    final Future<UserModel?> read = _readCurrentUserData(phone);
    _meRead = read;
    return read.whenComplete(() {
      if (identical(_meRead, read)) _meRead = null;
    });
  }

  Future<UserModel?> _readCurrentUserData(phone) async {
    if (!isGuestUser) {
      this.phone = phone;
      final ({UserModel user, bool listed, bool elevated}) me = await _meApi.meAndStanding();
      currentUserModel = me.user;
      // B1 is the authority on the moderator's standing at every load, both
      // ways; it says no time, so a yes is held for A7's twelve hours (see
      // ModeratorSession).
      ModeratorSession.instance.standing(listed: me.listed, elevated: me.elevated);
      await _readRejectionNote(currentUserModel!);

      _safeEmit(UserDataStates(
        userModel: currentUserModel!,
      ));
      return currentUserModel!;
    }
    return null;
  }

  /// B1 says where a contractor's verification stands and not the note; on a
  /// rejection the note is what tells them what to fix, so it is read from P2
  /// then — and only then: one request, for a rejected contractor alone.
  /// A read that fails leaves the card without the note rather than failing the
  /// profile.
  Future<void> _readRejectionNote(UserModel me) async {
    if (me.wasCustomer || me.verificationStatus != VerificationStatus.rejected) return;
    try {
      final MyVerification? mine = await _verificationStore.mine();
      if (mine != null && mine.status == VerificationStatus.rejected) me.verificationNote = mine.note;
    } catch (e, s) {
      _logError('getCurrentUserData P2', e, s);
    }
  }

  void emitWorkersByRatingStates() {
    _safeEmit(WorkersByRatingStates(
        workersByRating: workersByRating, completed: _completedFor(_ratingsKey)));
  }

  /// Re-emits the requests already in memory, without a request.
  ///
  /// The projects page needs a [CustomersAskedServices] on the wire before it
  /// can render anything, and the last state emitted is usually some other
  /// screen's. Calling `paginateAllAskedServices` just to get one would fetch
  /// the *next* page — a request per visit — because the first-page guard
  /// only fires when the in-memory list is empty. This says "here is what we
  /// already have" for free; the page falls back to a real fetch when the list
  /// is genuinely empty.
  void emitAskedServicesStates() {
    _safeEmit(CustomersAskedServices(
      askedServices,
      _completedFor(_currentAskedServicesKey),
      filter: askedServicesFilter,
    ));
  }

  void resetWorkersWhenDisposeWorkersPage() {
    workers = [];
    // A directory left is not held, so a move of the block list does not read
    // it again ([_onServerListChanged]); the page reads it afresh when opened.
    _workersKey = null;
  }

  /// When the server's block list moves ([BlockedUsers.serverListChanged]),
  /// the directory and the top-rated row (C1), the projects board (D1) and the
  /// gallery (C7) leave out the people the caller blocked, so a list held
  /// before the list moved is read again: its first page, with its filters as
  /// they stand once any read of it still out (which may have been answered
  /// before the move) has answered. Held is any of: read — with rows or with
  /// none, since a list whose every row was somebody blocked must come back
  /// when one is unblocked (the phone lane's reviewer, P22d-1); still showing
  /// rows though its last read failed, which drops the read mark (P22d-6); or
  /// being read. A list not loaded is read when it is opened.
  void _onServerListChanged() {
    if (isClosed) return;
    if (_held(_workersKey, workers, 'workers')) {
      unawaited(_afterTheReadOut('workers', () async {
        // Left while the read out answered: a directory not held is not read.
        if (_workersKey == null) return;
        await paginateAllWorkersByServiceAndLocation(
            location: _workersCity, service: _workersService, reset: true);
      }));
    }
    if (_held(_ratingsKey, workersByRating, _ratingsKey)) {
      unawaited(paginateAllWorkersByRatings(true));
    }
    if (!ratedFilter.isNone && _held(_ratedFilteredKey(ratedFilter), ratedFiltered, _ratedFilteredFamily)) {
      unawaited(paginateRatedFiltered(filter: ratedFilter, reset: true));
    }
    if (_held(_currentAskedServicesKey, askedServices, _askedServicesKey)) {
      unawaited(_afterTheReadOut(
          _askedServicesKey, () => paginateAllAskedServices(reset: true)));
    }
    if (_held('$_ideasKey|${_ideasFilterKey(ideasTrade, ideasCity)}', ideas, _ideasKey)) {
      // The carousel's floor, the larger of the two first loads'.
      unawaited(_afterTheReadOut(_ideasKey,
          () => paginateIdeas(reset: true, minPhotos: homeIdeasMinPhotos)));
    }
  }

  /// Whether the list under [key] is held: read (with rows or none), showing
  /// [rows], or being read by [family].
  bool _held(String? key, List<Object?> rows, String family) =>
      (key != null && _loadedAt.containsKey(key)) || rows.isNotEmpty || _inFlight[family] != null;

  /// [read], once every read of [family] still out has answered: the filters
  /// it reads are the ones standing then, so a filter chosen while a page was
  /// out runs first and the re-read follows it, rather than undoing it (the
  /// phone lane's reviewer, P22d-4).
  Future<void> _afterTheReadOut(String family, Future<void> Function() read) async {
    await _awaitInFlight(family);
    if (!isClosed) await read();
  }

  Future paginateAllWorkersByServiceAndLocation(
      {String? location, String? service, bool? reset}) async {
    // Normalised here rather than at the call site: the page's ternary was the
    // only thing standing between the sentinel and a filter on 'الكل' that
    // matches nothing, and this is a public method. Done before the key so
    // 'الكل' and "no filter" are one cache entry, not two.
    final String? wantedCity = AllCities.placeOrNull(location);
    final String key = 'workers|$service|$wantedCity';

    await _awaitInFlight('workers');

    final bool filterChanged = _workersKey != null && _workersKey != key;
    final bool wantsFirstPage =
        reset == true || filterChanged || workers.isEmpty;

    // Same filter, recently loaded, and not an explicit refresh: serve what is
    // already in memory.
    //
    // `reset != true` is what makes pull-to-refresh work. Without it a refresh
    // of an already-loaded list satisfied this guard and re-emitted the cached
    // page, so the gesture spun and changed nothing until the TTL lapsed.
    //
    // Deliberately not conditioned on `workers.isNotEmpty`: a genuinely empty
    // result is a result, and re-querying it on every visit to the page billed
    // a read to re-learn that the list is still empty.
    if (wantsFirstPage && !filterChanged && reset != true && _isFresh(key)) {
      _safeEmit(WorkersStates(workers, _completedFor(key)));
      return;
    }

    if (wantsFirstPage) workers = [];
    _workersKey = key;
    _workersService = service;
    _workersCity = wantedCity;

    _safeEmit(WorkersLoadingStates());

    await _runGuarded('workers', () async {
      try {
        final QueryPage page = await _reads.paginateAllWorkers(
          location: wantedCity,
          reset: wantsFirstPage,
          service: service,
        );

        workers.addAll(page.wellFormed.map((PageRow row) => UserModel.fromJson(row.data)));
        _markLoaded(key, completed: page.exhausted);
        _safeEmit(WorkersStates(workers, page.exhausted));
      } catch (e, s) {
        _logError('paginateAllWorkersByServiceAndLocation', e, s);
        _loadedAt.remove(key);
        _safeEmit(WorkersStates(workers, true, _describeError(e)));
      }
    });
  }

  Future paginateAllWorkersByRatings(bool? reset) async {
    const String key = _ratingsKey;

    await _awaitInFlight(key);

    final bool wantsFirstPage = reset == true || workersByRating.isEmpty;

    // See [paginateAllWorkersByServiceAndLocation]. This one is called as
    // `paginateAllWorkersByRatings(true)` by the home pull-to-refresh, so
    // without `reset != true` the top-rated carousel never refreshed at all.
    if (wantsFirstPage && reset != true && _isFresh(key)) {
      _safeEmit(WorkersByRatingStates(
          workersByRating: workersByRating, completed: _completedFor(key)));
      return;
    }

    // A re-read of the first page fills a new list and swaps it in when it lands, so the carousel
    // keeps what it shows meanwhile: the home feed re-reads every minute (the owner, 6 Nov
    // 2026; one minute since 12 Nov), and an emptied list drawn by any rebuild in between flashed blank.
    final List<UserModel> next = wantsFirstPage ? <UserModel>[] : workersByRating;

    await _runGuarded(key, () async {
      try {
        final QueryPage page = await _reads.paginateAllWorkers(
            byRating: true, reset: wantsFirstPage);

        next.addAll(page.wellFormed.map((PageRow row) => UserModel.fromJson(row.data)));
        workersByRating = next;
        _markLoaded(key, completed: page.exhausted);
        _safeEmit(WorkersByRatingStates(
            workersByRating: workersByRating, completed: page.exhausted));
      } catch (e, s) {
        _logError('paginateAllWorkersByRatings', e, s);
        _loadedAt.remove(key);
        _safeEmit(WorkersByRatingStates(
            workersByRating: workersByRating,
            completed: true,
            error: _describeError(e)));
      }
    });
  }

  /// «الأفضل تقييمًا» narrowed by its filters (the owner, 14 Nov 2026, first-hand: «in the all contractors best rated ones
  /// the page does not have any filtering add all the filters available»): a list of its own, read by
  /// [paginateRatedFiltered], so the home carousel's [workersByRating] stays the whole directory's best. Empty while no
  /// filter is set: the page then draws [workersByRating].
  List<UserModel> ratedFiltered = <UserModel>[];
  RatedFilter ratedFilter = RatedFilter.none;
  static const String _ratedFilteredFamily = 'ratedFiltered';
  static String _ratedFilteredKey(RatedFilter filter) => '$_ratedFilteredFamily|${filter.key}';

  /// A page of «الأفضل تقييمًا» under [filter], in the rating order: the first page when the filter changed, when [reset],
  /// or when nothing is held for it; else the next. A filter of none holds nothing ([resetRatedFiltered]).
  Future<void> paginateRatedFiltered({required RatedFilter filter, bool reset = false}) async {
    await _awaitInFlight(_ratedFilteredFamily);
    if (isClosed) return;
    if (filter.isNone) {
      resetRatedFiltered();
      return;
    }
    final String key = _ratedFilteredKey(filter);
    final bool changed = filter != ratedFilter;
    final bool first = reset || changed || !_loadedAt.containsKey(key);
    if (!first && _completedFor(key)) return;
    ratedFilter = filter;
    if (changed) {
      // A new filter is a new list: nothing of the last one is drawn under it while its first page is out.
      ratedFiltered = <UserModel>[];
      _safeEmit(RatedFilteredStates(filter: filter, workers: ratedFiltered, completed: false));
    }
    final List<UserModel> next = first ? <UserModel>[] : ratedFiltered;
    await _runGuarded(_ratedFilteredFamily, () async {
      try {
        final QueryPage page = await _reads.paginateAllWorkers(
          byRating: true,
          reset: first,
          service: filter.trade,
          location: filter.place,
          minRating: filter.minRating,
        );
        // The page closed while this page was out ([resetRatedFiltered]): nothing is drawn into a list not held.
        if (ratedFilter != filter) return;
        next.addAll(page.wellFormed.map((PageRow row) => UserModel.fromJson(row.data)));
        ratedFiltered = next;
        _markLoaded(key, completed: page.exhausted);
        _safeEmit(RatedFilteredStates(filter: filter, workers: ratedFiltered, completed: page.exhausted));
      } catch (e, s) {
        _logError('paginateRatedFiltered', e, s);
        if (ratedFilter != filter) return;
        _loadedAt.remove(key);
        _safeEmit(RatedFilteredStates(filter: filter, workers: ratedFiltered, completed: true, error: _describeError(e)));
      }
    });
  }

  /// The page closed: no filtered list is held, and the next opening starts on the whole directory's best.
  void resetRatedFiltered() {
    ratedFilter = RatedFilter.none;
    ratedFiltered = <UserModel>[];
    _heldRatedFiltered = null;
    _loadedAt.removeWhere((String key, DateTime _) => key.startsWith('$_ratedFilteredFamily|'));
  }

  /// [ratedFiltered] read again, quietly, the way [readWorkersByRatingAgain] reads the whole list: when the page is shown
  /// again, or a push is heard while it is on screen. Asked again while one is out, it is that one.
  Future<void> readRatedFilteredAgain() =>
      _ratedFilteredAgain ??= _readRatedFilteredAgain().whenComplete(() => _ratedFilteredAgain = null);
  Future<void>? _ratedFilteredAgain;

  Future<void> _readRatedFilteredAgain() async {
    await _awaitInFlight(_ratedFilteredFamily);
    if (isClosed) return;
    final RatedFilter filter = ratedFilter;
    if (filter.isNone) return;
    final int shown = ratedFiltered.length;
    if (shown > readAgainMaxRows) return;
    await _runGuarded(_ratedFilteredFamily, () async {
      final _ReadAgain<UserModel> again = await _readWorkersFromTop(shown,
          byRating: true,
          service: filter.trade,
          location: filter.place,
          minRating: filter.minRating);
      if (!again.landed || ratedFilter != filter) return;
      ratedFiltered = again.rows;
      _markLoaded(_ratedFilteredKey(filter), completed: again.exhausted);
      _safeEmit(RatedFilteredStates(filter: filter, workers: ratedFiltered, completed: again.exhausted));
    });
  }

  /// The most rows a list's read again reads back in one return ([readWorkersAgain], [readWorkersByRatingAgain],
  /// [readIdeasAgain]): ten pages of the directory, six of the gallery.
  static const int readAgainMaxRows = 150;

  /// The directory read again, quietly, when its page is shown again or a push is heard while it is on screen (the
  /// owner, 12 Nov 2026, first-hand: «update any page you navigate to it», «every push FCM notification should refresh
  /// its relevant page»): as many rows as it holds, from the top, swapped in when they land, so the list stays drawn
  /// and the place scrolled to keeps rows under it. A read that fails keeps what was shown and says nothing: nobody
  /// asked for it. A list held for another filter, or none (the page left, or another directory page closed over this
  /// one), is read the page's own way, from its first page. Nothing is read for a walk past [readAgainMaxRows].
  /// Asked again while one is out, it is that one: never two at once.
  Future<void> readWorkersAgain({String? location, String? service}) => _workersAgain ??=
      _readWorkersAgain(location: location, service: service).whenComplete(() => _workersAgain = null);
  Future<void>? _workersAgain;

  Future<void> _readWorkersAgain({String? location, String? service}) async {
    await _awaitInFlight('workers');
    if (isClosed) return;
    final String key = 'workers|$service|${AllCities.placeOrNull(location)}';
    if (_workersKey != key) {
      await paginateAllWorkersByServiceAndLocation(location: location, service: service, reset: true);
      return;
    }
    final int shown = workers.length;
    if (shown > readAgainMaxRows) return;
    await _runGuarded('workers', () async {
      final _ReadAgain<UserModel> again =
          await _readWorkersFromTop(shown, service: service, location: AllCities.placeOrNull(location));
      // Left while the read was out ([resetWorkersWhenDisposeWorkersPage]): a directory not held is not drawn into.
      if (_workersKey != key || !again.landed) return;
      workers = again.rows;
      _markLoaded(key, completed: again.exhausted);
      _safeEmit(WorkersStates(workers, again.exhausted));
    });
  }

  /// The top-rated list read again, quietly, the way [readWorkersAgain] reads the directory: when «الأفضل تقييمًا» is
  /// shown again, opened over the rows the cubit holds, or a push is heard while it is on screen. The home carousel
  /// shares the list and reads only its first page ([paginateAllWorkersByRatings]), and never while a page covers it.
  /// Asked again while one is out, it is that one.
  Future<void> readWorkersByRatingAgain() =>
      _ratingsAgain ??= _readWorkersByRatingAgain().whenComplete(() => _ratingsAgain = null);
  Future<void>? _ratingsAgain;

  Future<void> _readWorkersByRatingAgain() async {
    await _awaitInFlight(_ratingsKey);
    if (isClosed) return;
    final int shown = workersByRating.length;
    if (shown > readAgainMaxRows) return;
    await _runGuarded(_ratingsKey, () async {
      final _ReadAgain<UserModel> again = await _readWorkersFromTop(shown, byRating: true);
      if (!again.landed) return;
      workersByRating = again.rows;
      _markLoaded(_ratingsKey, completed: again.exhausted);
      _safeEmit(WorkersByRatingStates(workersByRating: workersByRating, completed: again.exhausted));
    });
  }

  /// [rows] of the directory read again from the top ([_readFromTop]).
  Future<_ReadAgain<UserModel>> _readWorkersFromTop(int rows,
          {String? service, String? location, bool byRating = false, double? minRating}) =>
      _readFromTop<UserModel>(
        rows,
        pageSize: ContractorsReads.pageSize,
        maxPageSize: ContractorsReads.maxPageSize,
        failure: byRating ? 'readWorkersByRatingAgain' : 'readWorkersAgain',
        ask: (bool fromTop, int limit) async {
          final QueryPage page = await _reads.paginateAllWorkers(
            reset: fromTop,
            service: service,
            location: location,
            byRating: byRating ? true : null,
            limit: limit,
            minRating: minRating,
          );
          return (
            rows: <(String, UserModel)>[for (final PageRow row in page.wellFormed) (row.id, UserModel.fromJson(row.data))],
            exhausted: page.exhausted,
          );
        },
      );

  /// [rows] of a list (a page of [pageSize] at least) read again from the top, in requests of up to [maxPageSize]:
  /// [ask] makes one request, from the top or on from the one before, and answers its rows by id and whether the list
  /// ended there. The APIs move their place in a list only once a request is answered, so the rows that landed are the
  /// ones that place now follows: none, and the list shown stays as it was; some, and they replace it, a list the next
  /// page continues (a failure part way leaves it unfinished, never ended).
  Future<_ReadAgain<T>> _readFromTop<T>(
    int rows, {
    required int pageSize,
    required int maxPageSize,
    required String failure,
    required Future<_Asked<T>> Function(bool fromTop, int limit) ask,
  }) async {
    final int want = rows < pageSize ? pageSize : rows;
    final List<T> fresh = <T>[];
    final Set<String> seen = <String>{};
    bool landed = false;
    bool exhausted = false;
    try {
      while (fresh.length < want) {
        final int left = want - fresh.length;
        // Each caller's [ask] has already parsed its rows the way its first page does (the directory through
        // `wellFormed`, the gallery through IdeasApi's own parse), so what comes back is never raw server rows.
        final _Asked<T> asked = await ask(!landed, left < maxPageSize ? left : maxPageSize);
        landed = true;
        int added = 0;
        for (final (String id, T row) in asked.rows) {
          // A row the keyset walk met twice (one that moved between two requests) is drawn once.
          if (!seen.add(id)) continue;
          fresh.add(row);
          added++;
        }
        exhausted = asked.exhausted;
        // A request that brought nothing new ends the walk, so no answer can keep it asking: the list it read is what
        // the API's place follows, and the next page continues from there.
        if (exhausted || added == 0) break;
      }
    } catch (e, s) {
      _logError(failure, e, s);
      exhausted = false;
    }
    return _ReadAgain<T>(fresh, landed: landed, exhausted: exhausted);
  }

  // ===========================================================================
  // معرض الأفكار — the inspiration gallery.
  //
  // Every contractor on this platform can publish photographs of finished work
  // ("أعمالي ومشاريعي السابقة"), and until this feed existed those photos were
  // reachable only by opening that one contractor's profile. A customer who
  // does not yet know which contractor they want — which is every customer at
  // the start — never saw a single one of them.
  //
  // It pages C7, a photograph a row; what C7 answers, and why, is
  // [IdeasReads]'s.
  // ===========================================================================

  List<IdeaPhoto> ideas = <IdeaPhoto>[];

  /// Trade the gallery is narrowed to, or `null` for everything.
  String? ideasTrade;

  /// City the gallery is narrowed to, or `null` / 'الكل' for everywhere.
  String? ideasCity;

  static const String _ideasKey = 'ideas';

  /// Upper bound on pages fetched in one [paginateIdeas] call while looking for
  /// contractors who have actually published work.
  ///
  /// Load-bearing, and more so than the equivalent on the requests feed: most
  /// accounts have an empty `projects` array, so a full page of contractors can
  /// contribute **zero** photos. Without the loop the gallery would open empty
  /// and unscrollable, with no way to reach the page that has the pictures on
  /// it; without the bound, a long run of portfolio-less accounts would burn
  /// reads unattended.
  static const int _ideasMaxRoundsPerCall = 5;

  /// How many photos the home carousel asks a first load to find before it
  /// stops paging.
  ///
  /// The feed reads *contractor* documents and flattens each one's `projects`
  /// array, so a single portfolio can satisfy a whole page — and the loop below
  /// used to stop the moment one round produced anything at all. On a platform
  /// where the newest contractor happens to have published one job, that put
  /// exactly one tile at the top of the home screen, every launch, forever:
  /// the ordering is `date` descending on the account, so it was the same tile
  /// every time. One picture in a row built to show pictures reads as a dead
  /// platform, not as a carousel.
  ///
  /// Three is the smallest number that reads as a row rather than an accident
  /// — the carousel shows roughly two and a half cards, so the third is what
  /// makes it look scrollable. It is a floor for the *first* load only; the
  /// gallery's own paging still asks for one page at a time.
  static const int homeIdeasMinPhotos = 3;

  /// Which slice of the gallery a filter pair identifies, for the cache key.
  static String _ideasFilterKey(String? trade, String? city) =>
      '${trade ?? 'all'}|${city ?? 'all'}';

  /// Normalises the city sentinel to `null`, so 'الكل' and "no filter" are one
  /// cache key and one query rather than two.
  static String? _cityOrNull(String? city) => AllCities.placeOrNull(city);

  Future<void> paginateIdeas({
    String? trade,
    String? city,
    bool reset = false,
    bool keepFilters = true,
    int minPhotos = 1,
  }) async {
    // `keepFilters` is what lets a caller say "the same gallery, one more page"
    // without having to re-state the filters it does not own — the scroll
    // listener at the bottom of the grid knows nothing about the chips at the
    // top of it.
    final String? wantedTrade =
        keepFilters && trade == null ? ideasTrade : _tradeOrNull(trade);
    final String? wantedCity =
        keepFilters && city == null ? ideasCity : _cityOrNull(city);

    final String key = '$_ideasKey|${_ideasFilterKey(wantedTrade, wantedCity)}';

    await _awaitInFlight(_ideasKey);

    final bool filterChanged = wantedTrade != ideasTrade || wantedCity != ideasCity;
    final bool wantsFirstPage = reset || filterChanged || ideas.isEmpty;

    // Same filter, recently loaded: serve what is already in memory. See
    // [paginateAllWorkersByServiceAndLocation] for why `!reset` has to be part of this.
    if (wantsFirstPage && !filterChanged && !reset && _isFresh(key)) {
      _safeEmit(IdeasStates(ideas, _completedFor(key),
          trade: wantedTrade, city: wantedCity));
      return;
    }

    // A new filter reuses the same underlying query, so the list and the
    // cursor have to be dropped together.
    // Another filter drops the list at once; the same one read again fills a new list and swaps it
    // in when it lands (the home feed's one-minute re-read, the owner, 6 and 12 Nov 2026).
    if (filterChanged) ideas = <IdeaPhoto>[];
    final List<IdeaPhoto> next = wantsFirstPage ? <IdeaPhoto>[] : ideas;
    ideasTrade = wantedTrade;
    ideasCity = wantedCity;

    await _runGuarded(_ideasKey, () async {
      try {
        bool completed = false;
        bool isFirstRound = wantsFirstPage;
        int added = 0;

        // Photos already in the list, so a contractor returned twice — which a
        // cursor cannot rule out when documents are being written underneath
        // it — does not put the same picture on the grid twice.
        final Set<String> seen =
            next.map((IdeaPhoto photo) => photo.id).toSet();

        // Keep going until this call has produced [minPhotos], not merely
        // until it has produced *something*.
        //
        // Counted against the shortfall rather than against zero, so
        // [minPhotos] is a floor on the list the caller ends up with and not a
        // per-call quota: a home load that already has two photos in hand asks
        // for one more, not three. Never below one, or a "load more" with a
        // full list would fetch nothing and the gallery would stop scrolling.
        //
        // The bound is still [_ideasMaxRoundsPerCall], so a platform that
        // genuinely has two photos on it costs the same five pages it always
        // did and then stops — the floor is what the caller wants, not a
        // promise.
        final int shortfall = minPhotos - (wantsFirstPage ? 0 : next.length);
        final int wanted = shortfall < 1 ? 1 : shortfall;
        for (int round = 0;
            round < _ideasMaxRoundsPerCall && added < wanted;
            round++) {
          final IdeasPage page = await _ideas.paginateIdeas(
            reset: isFirstRound,
            trade: wantedTrade,
            city: wantedCity,
          );
          isFirstRound = false;

          for (final IdeaPhoto photo in page.photos) {
            if (!seen.add(photo.id)) continue;
            next.add(photo);
            added++;
          }

          // Checked after the rows are taken, so the last page's contents are
          // never dropped on the way out.
          if (page.exhausted) {
            completed = true;
            break;
          }
        }

        _markLoaded(key, completed: completed);
        ideas = next;
        _safeEmit(IdeasStates(ideas, completed,
            trade: wantedTrade, city: wantedCity));
      } catch (e, s) {
        _logError('paginateIdeas', e, s);
        // What the rounds before the failure brought is the newest first page; nothing brought
        // keeps what was on screen.
        if (next.isNotEmpty) ideas = next;
        // Do not cache a failure: the retry row must hit the network again.
        _loadedAt.remove(key);
        _safeEmit(IdeasStates(ideas, true,
            error: _describeError(e), trade: wantedTrade, city: wantedCity));
      }
    });
  }

  /// Re-emits the gallery without querying.
  ///
  /// Same purpose as [emitAskedServicesStates]: a screen that opens onto a list
  /// already in memory needs a state on the wire, and calling the paginator to
  /// get one would fetch the *next* page and bill for it.
  void emitIdeasStates() {
    _safeEmit(IdeasStates(
      ideas,
      _completedFor('$_ideasKey|${_ideasFilterKey(ideasTrade, ideasCity)}'),
      trade: ideasTrade,
      city: ideasCity,
    ));
  }

  /// «معرض الأفكار» opened on [trade] and [city]: photographs held for them (the home carousel's, or the gallery's
  /// own from before) are drawn at once and read again behind them ([readIdeasAgain]); another filter, or none held,
  /// is read from its first page ([paginateIdeas]).
  Future<void> openIdeas({String? trade, String? city}) {
    if (ideas.isNotEmpty && _tradeOrNull(trade) == ideasTrade && _cityOrNull(city) == ideasCity) {
      emitIdeasStates();
      return readIdeasAgain();
    }
    return paginateIdeas(trade: trade ?? '', city: city, keepFilters: false);
  }

  /// The gallery read again, quietly, the way [readWorkersAgain] reads the directory: when «معرض الأفكار» is shown
  /// again, opened over the photographs the cubit holds ([openIdeas]), or a push is heard while it is on screen. As
  /// far as it was walked, under its filters as they stand (a filter chosen meanwhile waits for it: [paginateIdeas]
  /// waits for the read out); nothing past [readAgainMaxRows]. The home carousel shares the list and reads only its
  /// first page, and never while a page covers it. Asked again while one is out, it is that one.
  Future<void> readIdeasAgain() => _ideasAgain ??= _readIdeasAgain().whenComplete(() => _ideasAgain = null);
  Future<void>? _ideasAgain;

  Future<void> _readIdeasAgain() async {
    await _awaitInFlight(_ideasKey);
    if (isClosed) return;
    final int shown = ideas.length;
    if (shown > readAgainMaxRows) return;
    final String? trade = ideasTrade;
    final String? city = ideasCity;
    await _runGuarded(_ideasKey, () async {
      final _ReadAgain<IdeaPhoto> again = await _readFromTop<IdeaPhoto>(
        shown,
        pageSize: IdeasReads.pageSize,
        maxPageSize: IdeasReads.maxPageSize,
        failure: 'readIdeasAgain',
        ask: (bool fromTop, int limit) async {
          final IdeasPage page = await _ideas.paginateIdeas(reset: fromTop, trade: trade, city: city, limit: limit);
          return (
            rows: <(String, IdeaPhoto)>[for (final IdeaPhoto photo in page.photos) (photo.id, photo)],
            exhausted: page.exhausted,
          );
        },
      );
      if (!again.landed) return;
      ideas = again.rows;
      _markLoaded('$_ideasKey|${_ideasFilterKey(trade, city)}', completed: again.exhausted);
      _safeEmit(IdeasStates(ideas, again.exhausted, trade: trade, city: city));
    });
  }

  /// The trade counterpart of [_cityOrNull].
  ///
  /// Strips 'الكل' as well as the empty string. No entry of `jobs` is named
  /// that — the filter rail models "all trades" as a `null` chip whose *label*
  /// is the word — so a caller that passes the label instead of the value gets
  /// an unfiltered list rather than an `arrayContains` that matches nothing.
  static String? _tradeOrNull(String? trade) {
    final String trimmed = (trade ?? '').trim();
    if (trimmed.isEmpty || trimmed == AllCities.allSentinel) return null;
    return trimmed;
  }

  /// Which slice of the requests is currently loaded (الكل / المفتوحة /
  /// المغلقة). Contractors browse المفتوحة by default — the whole point of the
  /// open/closed flag is that they stop calling customers who already hired
  /// somebody.
  AskedServiceFilter askedServicesFilter = AskedServiceFilter.open;

  /// Upper bound on pages fetched in one [paginateAllAskedServices] call while
  /// looking for rows that match the filter.
  ///
  /// The open/closed tab is the server's (`RequestsApi.fetchBoard`), but a page
  /// is still narrowed here — blocked customers, and trades the catalogue
  /// cannot name — so a page can come back full and still contribute nothing
  /// to the list. Without this loop the list would be empty *and* unscrollable,
  /// leaving no way to reach the next page; without the bound, a long run of
  /// non-matching rows would spend requests unattended.
  static const int _askedServicesMaxRoundsPerCall = 4;

  /// Fewest rows one paginate call tries to add before it stops fetching.
  ///
  /// The round loops below used to run only while `added == 0` — "found
  /// *something*" — so a page whose rows were mostly eaten by the client-side
  /// filters could settle with one or two rows added and the screen looking
  /// stalled. Seven is roughly one phone screen of cards: enough that every
  /// fetch visibly moves the list. The rounds cap above still bounds the
  /// reads, so a feed that genuinely has fewer matching rows costs what it
  /// always did and then stops.
  static const int minRowsPerFetch = 7;

  /// Trades the contractor's work feed is currently narrowed to.
  ///
  /// Empty means "everything", which is what a customer and a signed-out
  /// browser always get. A contractor turning on "تناسب خدماتي" puts their own
  /// services in here.
  ///
  /// The match runs on the client, in the same pass as the blocked-author
  /// filter, rather than as an `array-contains-any` on the query. Three
  /// reasons, in order of weight: the query already carries an `orderBy` and a
  /// cursor, so adding an array clause needs a new composite index — and a
  /// missing index has already taken a whole tab of this app down for every
  /// user; `array-contains-any` caps at 30 values and cannot express
  /// "uncategorised requests match everyone", which is the rule that keeps the
  /// back catalogue visible; and the pages are being read and paid for either
  /// way, so filtering them here costs nothing extra.
  List<String> askedServicesTrades = <String>[];

  /// The "posted within" window the projects board is narrowed to. A range on
  /// `date`, already the ordered field — see `data/posted_since.dart`.
  PostedSince askedServicesSince = kAnyTime;

  /// Which slice of the feed a set of trades identifies, for the cache key.
  /// Sorted, so selecting the same trades in a different order is the same
  /// slice and does not re-bill a full re-read.
  static String _tradesKey(List<String> trades) {
    if (trades.isEmpty) return 'all';
    final List<String> sorted = List<String>.from(trades)..sort();
    return sorted.join(',');
  }

  /// The cache key the browse feed is currently loaded under.
  ///
  /// Filter AND trades — the same three segments [paginateAllAskedServices]
  /// stores against. The post-mutation emits used to rebuild this key by hand
  /// without the trades segment, which never matched a stored entry, so every
  /// close/offer/approve re-emitted a fully-loaded list as `completed: false`
  /// and re-armed the page's load-more affordance against an exhausted cursor.
  String get _currentAskedServicesKey =>
      '$_askedServicesKey|${askedServicesFilter.name}'
      '|${_tradesKey(askedServicesTrades)}|${askedServicesSince.days}';

  /// The most rows [readAskedServicesAgain] reads back in one return: six pages of the board.
  static const int askedServicesAgainMaxRows = 90;

  /// The projects board read again, quietly, when it is shown again or a push is heard while it is on screen (the
  /// owner, 12 Nov 2026: «update any page you navigate to it», «every push FCM notification should refresh its relevant
  /// page»). As many rows as the list holds are read again from the top and swapped in when they land
  /// ([paginateAllAskedServices] with `atLeast`): the list stays drawn, and the place a contractor scrolled to keeps
  /// its rows under it. A reset alone read the first page or so, and a list scrolled three pages down fell back to its
  /// first rows on every walk back from a project. Nothing is read for a walk past [askedServicesAgainMaxRows].
  Future<void> readAskedServicesAgain({AskedServiceFilter? filter, List<String>? trades, PostedSince? since}) async {
    final int shown = askedServices.length;
    if (shown > askedServicesAgainMaxRows) return;
    await paginateAllAskedServices(filter: filter, trades: trades, since: since, reset: true, atLeast: shown);
  }

  Future paginateAllAskedServices({
    AskedServiceFilter? filter,
    List<String>? trades,
    PostedSince? since,
    bool reset = false,
    int atLeast = 0,
  }) async {
    final AskedServiceFilter wanted = filter ?? askedServicesFilter;
    final List<String> wantedTrades = trades ?? askedServicesTrades;
    final PostedSince wantedSince = since ?? askedServicesSince;
    final String key = '$_askedServicesKey|${wanted.name}'
        '|${_tradesKey(wantedTrades)}|${wantedSince.days}';

    await _awaitInFlight(_askedServicesKey);

    final bool filterChanged = wanted != askedServicesFilter ||
        _tradesKey(wantedTrades) != _tradesKey(askedServicesTrades) ||
        wantedSince != askedServicesSince;
    final bool wantsFirstPage = reset || filterChanged || askedServices.isEmpty;

    // Same filter, recently loaded: serve what is already in memory.
    if (wantsFirstPage && !filterChanged && !reset && _isFresh(key)) {
      askedServicesFilter = wanted;
      _safeEmit(CustomersAskedServices(askedServices, _completedFor(key),
          filter: wanted));
      return;
    }

    // A new filter reuses the same underlying query, so the list and the
    // cursor have to be dropped together — paging on with a stale
    // cursor would skip straight past the newest matching requests.
    // Another slice drops the list at once; the same slice read again fills a new one and swaps it
    // in when it lands, so the board keeps what it shows meanwhile (the home feed's one-minute
    // re-read, the owner, 6 and 12 Nov 2026).
    if (filterChanged) askedServices = [];
    final List<AskedService> next = wantsFirstPage ? <AskedService>[] : askedServices;
    askedServicesFilter = wanted;
    askedServicesTrades = wantedTrades;
    askedServicesSince = wantedSince;

    await _runGuarded(_askedServicesKey, () async {
      try {
        bool completed = false;
        bool isFirstRound = wantsFirstPage;
        int added = 0;
        // A read again ([readAskedServicesAgain]) walks as far as the list it replaces: one round per page, and one
        // spare for rows the filter below eats.
        final int target = atLeast > minRowsPerFetch ? atLeast : minRowsPerFetch;
        final int pagesWanted = atLeast ~/ RequestsApi.pageSize + 2;
        final int rounds =
            pagesWanted > _askedServicesMaxRoundsPerCall ? pagesWanted : _askedServicesMaxRoundsPerCall;

        for (int round = 0;
            round < rounds && added < target;
            round++) {
          // The trades go to the store, which narrows on the server; a label the
          // catalogue cannot name is narrowed by the filter below (`RequestsApi`).
          final QueryPage page = await _board.fetchBoard(
              reset: isFirstRound,
              filter: wanted,
              postedAfter: wantedSince.cutoff,
              trades: wantedTrades);
          isFirstRound = false;

          // Counted after filtering, not before: the loop keeps fetching until
          // [minRowsPerFetch] rows survive it, so a page that held nothing in
          // the wanted trades has to read as "found nothing" and pull the next
          // one.
          final List<AskedService> visible = page.wellFormed
              .map((PageRow row) => AskedService.fromJson(row.data))
              .where((AskedService service) =>
                  // Uncategorised requests match everyone — see
                  // [AskedService.matchesServices]. The round loop below keeps
                  // pulling while nothing survives this, so narrowing the feed
                  // to one trade cannot leave the contractor staring at an
                  // empty list while matching requests sit on the next page.
                  (wantedTrades.isEmpty ||
                      service.matchesServices(wantedTrades)))
              .toList();

          next.addAll(visible);
          added += visible.length;

          // Checked after the rows are taken, so the last page's contents are
          // never dropped on the way out.
          if (page.exhausted) {
            completed = true;
            break;
          }
        }

        askedServices = next;
        _markLoaded(key, completed: completed);
        _safeEmit(CustomersAskedServices(askedServices, completed, filter: wanted));
      } catch (e, s) {
        _logError('paginateAllAskedServices', e, s);
        // As the gallery: rounds that landed before the failure are kept, none keeps the old rows.
        if (next.isNotEmpty) askedServices = next;
        // Do not cache a failure: the retry row must hit the network again.
        _loadedAt.remove(key);
        _safeEmit(CustomersAskedServices(askedServices, true,
            error: _describeError(e), filter: wanted));
      }
    });
  }

  // ===========================================================================
  // "طلباتي" — the signed-in customer's own requests.
  //
  // Its own list, its own cursor and its own state, fed by a direct query on
  // `users/{phone}/askedServices`. The screen used to render
  // [askedServices] — the global browse feed — filtered by `customerPhone` on
  // the client, which billed a page of everybody's requests per page of the
  // caller's own and hid their requests entirely once the platform had
  // [ContractorsReads.pageSize] newer ones from other people.
  // ===========================================================================

  List<AskedService> myAskedServices = [];

  /// Which slice of [myAskedServices] is loaded. Defaults to الكل: a customer
  /// looking at their own posts wants all of them, open and closed.
  AskedServiceFilter myAskedServicesFilter = AskedServiceFilter.all;

  static const String _myAskedServicesKey = 'myAskedServices';

  /// See [_askedServicesMaxRoundsPerCall] — the open/closed filter runs
  /// client-side here too, so a full page can still contribute nothing.
  Future<void> paginateMyAskedServices({
    AskedServiceFilter? filter,
    bool reset = false,
  }) async {
    final String? me = currentUserModel?.phone ?? (phone.isEmpty ? null : phone);
    final AskedServiceFilter wanted = filter ?? myAskedServicesFilter;

    if (isGuestUser || me == null || me.isEmpty) {
      myAskedServicesFilter = wanted;
      _safeEmit(MyAskedServices(const <AskedService>[], true, filter: wanted));
      return;
    }

    final String key = '$_myAskedServicesKey|$me|${wanted.name}';
    await _awaitInFlight(_myAskedServicesKey);

    final bool filterChanged = wanted != myAskedServicesFilter;
    final bool wantsFirstPage =
        reset || filterChanged || myAskedServices.isEmpty;

    if (wantsFirstPage && !filterChanged && !reset && _isFresh(key)) {
      myAskedServicesFilter = wanted;
      _safeEmit(MyAskedServices(myAskedServices, _completedFor(key), filter: wanted));
      return;
    }

    if (wantsFirstPage) myAskedServices = [];
    myAskedServicesFilter = wanted;

    await _runGuarded(_myAskedServicesKey, () async {
      try {
        bool completed = false;
        bool isFirstRound = wantsFirstPage;
        int added = 0;

        for (int round = 0;
            round < _askedServicesMaxRoundsPerCall && added < minRowsPerFetch;
            round++) {
          final QueryPage page = await _mine.fetchMine(
            phone: me,
            reset: isFirstRound,
            filter: wanted,
          );
          isFirstRound = false;

          // Each request once: a cursor D9 refused is answered with its first page again.
          final Set<String> held = <String>{for (final AskedService a in myAskedServices) if (a.apiId.isNotEmpty) a.apiId};
          myAskedServices.addAll(page.wellFormed
              .map((PageRow row) => AskedService.fromJson(row.data))
              .where((AskedService a) => a.apiId.isEmpty || held.add(a.apiId)));
          added += page.length;

          if (page.exhausted) {
            completed = true;
            break;
          }
        }

        _markLoaded(key, completed: completed);
        _safeEmit(MyAskedServices(myAskedServices, completed, filter: wanted));
      } catch (e, s) {
        _logError('paginateMyAskedServices', e, s);
        _loadedAt.remove(key);
        _safeEmit(MyAskedServices(myAskedServices, true,
            error: _describeError(e), filter: wanted));
      }
    });
  }

  /// Re-emits "طلباتي" from the current in-memory list.
  void _emitMyAskedServices() {
    _safeEmit(MyAskedServices(
      myAskedServices,
      _completedFor(
        '$_myAskedServicesKey|${currentUserModel?.phone ?? phone}'
        '|${myAskedServicesFilter.name}',
      ),
      filter: myAskedServicesFilter,
    ));
  }

  /// Closes ("تم العثور على مقاول") or reopens one request, and reports whether
  /// the write landed.
  ///
  /// The in-memory model is mutated **only after** the server acknowledges the
  /// write, so a failed close never leaves the card claiming to be closed; on
  /// failure the reason is carried in
  /// [CustomersAskedServices.statusError] and `false` comes back so the caller
  /// can skip its success toast.
  ///
  /// The request is not dropped from the loaded list when it stops matching the
  /// active filter: the owner closing their own request should watch it go grey
  /// in place, not watch it vanish.
  Future<bool> setAskedServiceOpenFromCubit({
    required AskedService askedService,
    required bool isOpen,
  }) async {
    final String key = _currentAskedServicesKey;

    _safeEmit(CustomersAskedServices(askedServices, _completedFor(key),
        filter: askedServicesFilter, statusUpdatingDate: askedService.date));

    lastRequestFailure = null;
    try {
      // Through the seam (H4h-3): D5.
      await _requests.setOpen(askedService, isOpen: isOpen);

      askedService.isOpen = isOpen;
      // The lists may hold a different instance deserialized from the same
      // document (the detail page is handed one object, the list another), and
      // "طلباتي" holds its own copies of the same requests.
      for (final AskedService loaded in <AskedService>[
        ...askedServices,
        ...myAskedServices,
      ]) {
        if (loaded.isSameRequest(askedService)) {
          loaded.isOpen = isOpen;
        }
      }

      _safeEmit(CustomersAskedServices(askedServices, _completedFor(key),
          filter: askedServicesFilter));
      _emitMyAskedServices();

      // A REOPENED project's offers wait again, and only the server can say how many: D9 and D10 send 0 for a closed
      // project (nothing on it can be decided, request-routes.ts), so a «مشاريعي» read while it was closed left 0 on
      // every copy here, and the card lost «عرضان بانتظار قرارك» until the page was entered again (pathwalk seedT P10,
      // 9 Dec 2026). One D10 read of this project, by its owner, on a reopen only; a read that fails leaves the count
      // as it was, and the page's next read corrects it.
      if (isOpen) await _rereadOffersWaiting(askedService);

      return true;
    } catch (e, s) {
      _logError('setAskedServiceOpenFromCubit', e, s);
      lastRequestFailure = _failureToken(e);
      _safeEmit(CustomersAskedServices(askedServices, _completedFor(key),
          filter: askedServicesFilter, statusError: _describeError(e)));
      return false;
    }
  }

  /// [setAskedServiceOpenFromCubit]'s reopen: the server's count of [request]'s offers still waiting, onto [request] and
  /// every copy of it in both lists, and «طلباتي» drawn again. Nothing moves when the read fails or finds nothing.
  Future<void> _rereadOffersWaiting(AskedService request) async {
    final String id = request.apiId;
    if (id.isEmpty) return;
    final AskedService? fresh = await mineDetailById(id);
    final int? waiting = fresh?.pendingOffersCount;
    if (waiting == null) return;
    request.pendingOffersCount = waiting;
    for (final AskedService loaded in <AskedService>[...askedServices, ...myAskedServices]) {
      if (loaded.isSameRequest(request)) loaded.pendingOffersCount = waiting;
    }
    _emitMyAskedServices();
  }

  /// Asks one named contractor to quote on one of this customer's projects.
  ///
  /// The store's invitation is the whole of it (W-8i2): the server keeps it —
  /// once per customer, contractor and project, ever, from any device — and
  /// writes the contractor's notice in its own copy.
  ///
  /// A note on this device ([hasInvited]) is the first check, exactly
  /// like [registerAskedServiceView]'s: without it the button is a "poke" — a
  /// customer who taps it three times sends three pushes, and the contractor
  /// learns to ignore the one notification that means somebody actually chose
  /// them. The note is written once the store took the invitation — or said it
  /// stood already — so a failed send can be retried.
  ///
  /// Returns `false` when this contractor has already been invited to this
  /// project, so the caller can say so rather than reporting a send that did
  /// not happen. A store's refusal is thrown, for the caller to word; a project
  /// or a contractor the store cannot address is a [StateError].
  Future<bool> inviteContractorToBid({
    required AskedService askedService,
    required UserModel contractor,
  }) async {
    final String? key = _invitedKey(askedService, contractor);
    if (key == null) throw StateError('this build cannot address the project or the contractor');
    if (contractor.phone.isNotEmpty && contractor.phone == askedService.customerPhone) return false;

    final SharedPreferences prefs = await SharedPreferences.getInstance();
    if (prefs.getBool(key) == true) return false;

    final bool invited = await _requests.invite(askedService, contractor);
    // Invited now or before — from this device or another — the pair stands.
    await prefs.setBool(key, true);
    return invited;
  }

  /// Whether this device has already invited [contractor] to [project].
  Future<bool> hasInvited({
    required AskedService project,
    required UserModel contractor,
  }) async {
    final String? key = _invitedKey(project, contractor);
    if (key == null) return false;
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    return prefs.getBool(key) == true;
  }

  /// This device's note that the signed-in customer invited [contractor] to
  /// [project], by the two ids the API invites by. Null when either is
  /// missing.
  String? _invitedKey(AskedService project, UserModel contractor) {
    final String at = project.apiId;
    final String to = contractor.apiId;
    if (at.isEmpty || to.isEmpty) return null;
    return 'invited|$phone|$at|$to';
  }

  /// A one-line version of a project's details, for a card in "عروضي".
  static String _excerpt(String raw, {int max = 120}) {
    final String trimmed = raw.trim().replaceAll(RegExp(r'\s+'), ' ');
    if (trimmed.length <= max) return trimmed;
    return '${cutText(trimmed, max)}...';
  }

  /// [_excerpt], for test/text_cut_test.dart. The private name stays: the site's offers test pins
  /// this file's `title: _excerpt(askedService.serviceDetails, max: 60)` by its spelling.
  @visibleForTesting
  static String excerptOf(String raw, {int max = 120}) => _excerpt(raw, max: max);

  /// Files the signed-in contractor's offer for [askedService].
  ///
  /// Throws on failure so the caller can keep its "تم إرسال عرضك" toast behind
  /// a completed write; the local counter is only bumped for a genuinely new
  /// application, matching what the batch did on the server.
  ///
  /// The quote arguments all default to "not stated", so an offer carrying only
  /// a message stays a legal offer — see [ServiceApplication] for why an
  /// unpriced bid is a first-class case rather than an incomplete one.
  Future<void> applyToAskedServiceFromCubit({
    required AskedService askedService,
    required String message,
    num price = 0,
    int durationDays = 0,
    QuotePriceMode priceMode = QuotePriceMode.total,
    List<QuotePriceLine> priceLines = const <QuotePriceLine>[],
    String startsOn = '',
    String endsOn = '',
    String warranty = '',
    List<ProposedStage> proposedStages = const <ProposedStage>[],
  }) async {
    final UserModel? me = currentUserModel;
    if (me == null) {
      throw StateError('No signed-in user: applying requires an account.');
    }

    // The button is hidden on a request that is off the market, but a
    // notification deep-link, "عروضي", or a stale feed card can still land
    // here — and an offer filed onto a project that is closed, being built or
    // finished is noise for the customer and false hope for the contractor.
    if (!askedService.isOpen) {
      throw StateError('لم يعد هذا الطلب يستقبل عروضًا');
    }


    // Clamped here as well as in the form and by the API (D13). This is the
    // last place the values are ordinary Dart before they become a document
    // other people price decisions against, and a negative or absurd figure
    // must never reach the customer's comparison bar.
    final num safePrice =
        (!price.isFinite || price <= 0) ? 0 : (price > kMaxQuotePrice ? kMaxQuotePrice : price);
    final int safeDuration = durationDays <= 0
        ? 0
        : (durationDays > kMaxQuoteDurationDays
            ? kMaxQuoteDurationDays
            : durationDays);

    final ServiceApplication application = ServiceApplication(
      contractorPhone: me.phone,
      contractorName: me.name,
      contractorImageUrl: me.imageUrl,
      message: message.trim(),
      date: DateTime.now().toString(),
      price: safePrice,
      durationDays: safeDuration,
      // The offer sheet's terms (0501): each through the model's own reading, the one clamp for every field of them,
      // and no more lines than the API takes; the period both or neither.
      priceMode: priceMode,
      priceLines: <QuotePriceLine>[
        for (final QuotePriceLine line in priceLines.take(kMaxPriceLines)) QuotePriceLine.fromJson(line.toJson()),
      ],
      startsOn: quoteDay(startsOn).isEmpty || quoteDay(endsOn).isEmpty ? '' : startsOn,
      endsOn: quoteDay(startsOn).isEmpty || quoteDay(endsOn).isEmpty ? '' : endsOn,
      warranty: warranty.trim(),
      // Copied onto the offer so "عروضي" can render it without reading the
      // parent request back. Excerpted, because the full details can run to
      // 4000 characters and this is one line on a card.
      projectSummary: _excerpt(askedService.serviceDetails),
      projectLocation: askedService.location,
      customerName: askedService.customerName,
      // The milestones too, where every other term is clamped (rev, H5-1b-3a): each through
      // `ProposedStage.fromJson`, the one clamp for every field of a stage, and no more than the
      // twelve the API takes. Unclamped, one typed past D13's bounds lost the whole save to a 400.
      proposedStages: <ProposedStage>[
        for (final ProposedStage stage in proposedStages.take(kMaxProposedStages))
          ProposedStage.fromJson(stage.toJson()),
      ],
    );

    final bool isNew;
    lastQuoteFailureDetail = null;
    try {
      isNew = await _quotes.fileQuote(askedService, application);
    } on ApiException catch (e) {
      // The API's refusal by name, said as the cubit's own refusals are said: a StateError whose
      // message the sheet shows as it is («لم يعد هذا الطلب يستقبل عروضًا», «هذه الخدمة للمقاولين
      // فقط») — never dressed up as a retryable failure. Its status and reason are kept beside the sentence, as
      // every other door keeps them (`quote_sent_once` forgets the draft; the 409 rule reads them).
      lastQuoteFailureDetail = QuoteFailure.of(e);
      throw StateError(apiMessage(e));
    }

    if (isNew) {
      askedService.applicationsCount++;
      // The same project elsewhere in the feed, by its address (O-4).
      for (final AskedService loaded in askedServices) {
        if (loaded.isSameRequest(askedService) && !identical(loaded, askedService)) {
          loaded.applicationsCount = askedService.applicationsCount;
        }
      }
      _safeEmit(CustomersAskedServices(
          askedServices, _completedFor(_currentAskedServicesKey),
          filter: askedServicesFilter));
    }

    // Only a genuinely new application is announced. Re-filing edits the same
    // document (the id is the contractor's phone), and pushing "عرض جديد" every
    // time a contractor fixes a typo in their message would train the customer
    // to ignore the notification that matters.
    // Each only where the store does not do it itself (`ContractorQuotes`): the API times the
    // response and tells the customer in the save's own transaction (0307, 0308), and doing it
    // here too would tell the customer twice.
  }

  // ===========================================================================
  // "عروضي" — every offer the signed-in contractor has filed.
  //
  // The mirror of "طلباتي". A customer could always see their own projects;
  // a contractor who had bid on ten of them had no list at all and had to
  // remember which ones, then find each by scrolling the feed. With a price on
  // every offer that is money they cannot track.
  //
  // Fed by a `collectionGroup` query with its own cursor, and rendered entirely
  // from the offer documents — the project excerpt is denormalised onto them,
  // so drawing the list costs exactly the pages it reads and not one read more.
  // ===========================================================================

  List<MyOffer> myOffers = <MyOffer>[];

  OfferFilter myOffersFilter = OfferFilter.all;

  /// «عروضي»'s order: the newest filed first until the contractor picks another (the owner, 16 Nov 2026).
  OfferSort myOffersSort = OfferSort.latest;

  /// How many offers each of «عروضي»'s chips holds, as the last first page said; null until one is read.
  OfferCounts? myOffersCounts;

  static const String _myOffersKey = 'myOffers';

  /// A project under review, owned by the row's PARENT id rather than by its
  /// payload: the payload's own `customerPhone` predates the rule that checks
  /// it, and the review write has to address the right subcollection. A row
  /// with no payload is not a project. Public and pure, like [offerFrom].
  static AskedService? projectForReviewFrom(PageRow row) {
    if (row.data.isEmpty) return null;
    final AskedService project = AskedService.fromJson(row.data);
    // .../users/{owner}/askedServices/{date} → ancestors [owner].
    final String owner = row.ancestors.isEmpty ? '' : row.ancestors.last;
    if (owner.isNotEmpty) project.customerPhone = owner;
    return project;
  }

  /// Rebuilds a [MyOffer] from a row and the ancestors it was found under.
  ///
  /// The ancestors are the only place the project's identity survives a
  /// collection group query, and reading them costs nothing. A row whose
  /// ancestry is not the expected depth is skipped rather than guessed at — it
  /// is not an offer on a project, whatever else it is. Public and pure so the
  /// rule is held by a test rather than by a comment.
  static MyOffer? offerFrom(PageRow row) {
    if (row.data.isEmpty) return null;

    // An offer the API answers (D19, H5-1b-3) has no path at all: it carries its project's
    // address instead, which is what D2 opens it by and D14 withdraws by. Only such a row, with no
    // ancestors — the depth rule below decides only a row with ancestors, which the API never sends.
    final Object? apiId = row.data['projectApiId'];
    if (row.ancestors.isEmpty && apiId is String && apiId.isNotEmpty) {
      final Object? filed = row.data['date'];
      return MyOffer(
        application: ServiceApplication.fromJson(row.data),
        customerPhone: '',
        serviceDate: filed is String ? filed : '',
        projectApiId: apiId,
        chip: OfferFilter.chipFromWire(row.data['chip']),
      );
    }

    // .../users/{customerPhone}/askedServices/{serviceDate}/applications/{id}
    // → ancestors [customerPhone, serviceDate], outermost first. EXACTLY two:
    // a collection-group query matches `applications` at any depth, and an
    // offer found deeper is not an offer on a project (51 fix, c8).
    if (row.ancestors.length != 2) return null;
    final String customerPhone = row.ancestors[0];
    final String serviceDate = row.ancestors[1];
    if (customerPhone.isEmpty || serviceDate.isEmpty) return null;

    return MyOffer(
      application: ServiceApplication.fromJson(row.data),
      customerPhone: customerPhone,
      serviceDate: serviceDate,
    );
  }

  Future<void> paginateMyOffers({
    OfferFilter? filter,
    OfferSort? sort,
    bool reset = false,
  }) async {
    final OfferFilter wanted = filter ?? myOffersFilter;
    final OfferSort order = sort ?? myOffersSort;
    final String key = '$_myOffersKey|${wanted.name}|${order.name}';

    await _awaitInFlight(_myOffersKey);

    final bool filterChanged = wanted != myOffersFilter || order != myOffersSort;
    final bool wantsFirstPage = reset || filterChanged || myOffers.isEmpty;

    if (wantsFirstPage && !filterChanged && !reset && _isFresh(key)) {
      myOffersFilter = wanted;
      myOffersSort = order;
      _safeEmit(MyOffers(myOffers, _completedFor(key), filter: wanted, sort: order, counts: myOffersCounts));
      return;
    }

    if (wantsFirstPage) myOffers = <MyOffer>[];
    myOffersFilter = wanted;
    myOffersSort = order;

    final String me = phone;
    if (me.isEmpty) {
      // A guest has no offers, and asking for them would throw in the data
      // layer. Terminal, so the footer settles instead of spinning.
      _markLoaded(key, completed: true);
      _safeEmit(MyOffers(myOffers, true, filter: wanted, sort: order, counts: myOffersCounts));
      return;
    }

    await _runGuarded(_myOffersKey, () async {
      try {
        bool completed = false;
        bool isFirstRound = wantsFirstPage;
        int added = 0;

        // Same round loop as the request feed: a page the filter below empties must not be read as
        // the end of the list.
        for (int round = 0;
            round < _askedServicesMaxRoundsPerCall && added < minRowsPerFetch;
            round++) {
          // Through the seam (H5-1b-3): the API narrows to [wanted] and orders by [order] itself,
          // and the filter below is then a no-op.
          final QueryPage page = await _quotes.fetchMyOffers(
            contractorPhone: me,
            reset: isFirstRound,
            filter: wanted,
            sort: order,
          );
          // The first page's counts: every chip's, over every offer of the caller's.
          if (isFirstRound && page is OffersPage && page.counts != null) myOffersCounts = page.counts;
          isFirstRound = false;

          final List<MyOffer> visible = <MyOffer>[];
          for (final PageRow row in page.wellFormed) {
            final MyOffer? offer = offerFrom(row);
            if (offer == null) continue;
            // D19 lists the caller's own offers whoever posted the project: `ContractorQuotes`'
            // declared divergence — the contractor's own record, nothing disclosed (rev, H5-1b-3b).
            if (!wanted.matches(offer)) continue;
            visible.add(offer);
          }

          myOffers.addAll(visible);
          added += visible.length;

          if (page.exhausted) {
            completed = true;
            break;
          }
        }

        _markLoaded(key, completed: completed);
        _safeEmit(MyOffers(myOffers, completed, filter: wanted, sort: order, counts: myOffersCounts));
      } catch (e, s) {
        _logError('paginateMyOffers', e, s);
        _loadedAt.remove(key);
        _safeEmit(MyOffers(myOffers, true,
            error: _describeError(e), filter: wanted, sort: order, counts: myOffersCounts));
      }
    });
  }

  /// The project one of this contractor's offers was filed on. One read.
  ///
  /// `null` when the customer has since deleted it, which the caller reports as
  /// "لم يعد هذا المشروع متاحا" rather than as a failure.
  Future<AskedService?> loadOfferProject(MyOffer offer) {
    // By the project's address, through the board's reads — D2, which shows a project on the board
    // or off it (0317), and off it gives its free-text answers to its parties alone: this
    // contractor, who quoted, is one (the owner, 4 October 2026).
    return _board.fetchOne(offer.projectApiId);
  }

  /// Takes the signed-in contractor's offer off the table.
  ///
  /// A status change, never a delete: deleting would make the offer disappear
  /// from under a customer who was midway through comparing it, and
  /// `applicationsCount` could only ever step forward under `firestore.rules`,
  /// so nothing could decrement it honestly anyway.
  ///
  /// Refuses once the offer has been accepted. Walking away from work you have
  /// been awarded is a conversation in the chat that acceptance opened, not a
  /// silent status flip the customer finds out about by refreshing.
  ///
  /// Throws on failure so the caller keeps its success toast behind a completed
  /// write.
  Future<void> withdrawOfferFromCubit(MyOffer offer) async {
    final ServiceApplication application = offer.application;
    if (!application.canWithdraw) {
      throw StateError('Only a pending offer can be withdrawn.');
    }

    lastQuoteFailureDetail = null;
    try {
      await _quotes.withdrawOffer(offer);
    } on ApiException catch (e) {
      // The API's refusal by name — a quote the customer has decided on, or one withdrawn too often
      // inside the hour (0307) — as the page shows the cubit's own refusals: a StateError's message. Its status and reason are
      // kept beside it (a 409 reads the page again, a 429 never does).
      lastQuoteFailureDetail = QuoteFailure.of(e);
      throw StateError(lastQuoteFailureDetail!.sentence);
    }

    // Mutated only after the server write landed.
    application.status = ServiceApplicationStatus.withdrawn;
    // The order and the chips' numbers carried, as every other emit of «عروضي» does: without them the chips drew no number
    // until the next page (pathwalk seedT P13, 9 Dec 2026).
    _safeEmit(MyOffers(myOffers, _completedFor('$_myOffersKey|${myOffersFilter.name}|${myOffersSort.name}'),
        filter: myOffersFilter, sort: myOffersSort, counts: myOffersCounts));

  }

  /// Counts this user's first view of [askedService].
  ///
  /// Deduplicated in `shared_preferences`, so a request the user keeps
  /// reopening is one write ever, not one per visit. The owner's own visits and
  /// guests are not counted — an owner refreshing their own post would
  /// otherwise inflate the number they are trying to read, and guests have no
  /// identity to deduplicate against.
  ///
  /// Failures are swallowed: a view counter must never block or interrupt
  /// opening a request.
  Future<void> registerAskedServiceView(AskedService askedService) async {
    if (isGuestUser || phone.isEmpty) return;
    if (askedService.customerPhone == phone) return;

    // A row the API's board answered carries no customer phone (H5-0b): it is counted by its
    // address (D8), under a key of its own — the phone-and-date key would be '|<date>' for every
    // such row.
    final bool api = askedService.apiId.isNotEmpty;
    final String key = api
        ? 'viewed|$phone|api:${askedService.apiId}'
        : 'viewed|$phone|${askedService.customerPhone}|${askedService.date}';
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      if (prefs.getBool(key) == true) return;

      await _board.recordView(askedService);

      // Only after the write lands, so a failed write is retried next time.
      await prefs.setBool(key, true);
      askedService.views++;
    } catch (e, s) {
      _logError('registerAskedServiceView', e, s);
    }
  }

  /// One project whole from the public board (H5-0b): the API's D2 — its galleries, answers and
  /// district, which the board's card does not carry — as whoever is signed in. Null when it is not
  /// on the board.
  Future<AskedService?> loadBoardProject(String apiId) => _board.fetchOne(apiId);

  /// Whether the request [apiId] is the signed-in viewer's own, where the row cannot say: a board's row names
  /// no customer (H5-0b). One read of the viewer's own door (D10), whose 404 is a stranger's request or nobody's,
  /// so the page learns only whether it is the viewer's. False, and nothing asked, for a guest or a viewer the API
  /// has not named (the door is signed), or a row with no address; false for a read that failed: the page then
  /// offers its report menu, and the server refuses one's own (409 `self`) all the same.
  Future<bool> ownsRequestOnServer(String apiId) async {
    if (apiId.isEmpty || (currentUserModel?.apiId ?? '').isEmpty) return false;
    try {
      return await _ownAdvert.request(apiId);
    } catch (e) {
      debugPrint('UsersCubit.ownsRequestOnServer: $e');
      return false;
    }
  }

  /// One page of the quotes on the customer's own [askedService], from [after]'s place or the first,
  /// through the seam (H5-1b-3): D11, paged (D11-PAGE).
  Future<QuotesOnPage> loadAskedServiceApplications(AskedService askedService, {PageCursor? after}) =>
      _customerQuotes.fetchQuotesOn(askedService, after: after);

  /// ONE quote of the customer's own [askedService] as the server holds it now (D18), through the seam: what the hire's checked read asks, in place
  /// of paging the list to find the offer (offrw B6b). Null for a quote the API does not find; a read that failed throws.
  Future<ServiceApplication?> loadAskedServiceApplication(AskedService askedService, ServiceApplication application) =>
      _customerQuotes.fetchQuoteOn(askedService, application);

  /// The signed-in contractor's own application on [askedService], or `null`.
  Future<ServiceApplication?> loadMyApplication(
      AskedService askedService) async {
    if (phone.isEmpty) return null;
    return _quotes.fetchMyQuote(askedService, contractorPhone: phone);
  }

  /// The signed-in contractor's own offer on the project [projectApiId], by D12 alone: ONE read of the offer itself. «عروضي» judges a
  /// withdrawal that got no answer by it (offrw B2 review, A-F1): its own list is filtered and paged, and an offer the withdrawal moved
  /// out of the chip, or one that sits past the first page, is no longer in the list a reset reads. Null for no such offer.
  Future<ServiceApplication?> loadMyApplicationOn(String projectApiId) async {
    if (phone.isEmpty || projectApiId.isEmpty) return null;
    return _quotes.fetchMyQuote(AskedService.fromJson(<String, dynamic>{'apiId': projectApiId}), contractorPhone: phone);
  }

  /// Proposes, confirms or declines the site visit on one offer, and tells the
  /// other side.
  ///
  /// [actorName] is passed in rather than read off `currentUserModel`, because
  /// this is called from both sides of the deal and each screen already knows
  /// which name belongs on the notification.
  Future<void> setSiteVisitFromCubit({
    required AskedService askedService,
    required ServiceApplication application,
    required SiteVisitStatus status,
    required String visitAt,
    required String actorName,
    required String whenLabel,
  }) async {
    final String me = phone;
    if (me.isEmpty) {
      // In the page's words: the section shows a StateError's message as it is (H5-1d).
      throw StateError('سجّل الدخول لترتيب موعد المعاينة');
    }

    // A proposal is owned by whoever made it; confirming and declining answer
    // an existing one and must leave that ownership alone, or the two sides
    // swap roles and each waits on the other.
    final String proposedBy = status == SiteVisitStatus.proposed
        ? me
        : application.visitProposedBy;

    lastQuoteFailureDetail = null;
    try {
      // Through the seam (H5-1d): D17.
      await _negotiation.setVisit(askedService, application,
          status: status, visitAt: visitAt, proposedBy: proposedBy);
    } on ApiException catch (e) {
      // The API's refusal by name — the moment not ahead, nothing proposed to answer, one's own
      // proposal, a quote no longer live — reaches the page as its sentence, with its status and reason beside it.
      lastQuoteFailureDetail = QuoteFailure.of(e);
      throw StateError(lastQuoteFailureDetail!.sentence);
    }

    // Only after the write lands.
    application.visitAt = visitAt;
    application.visitStatus = status;
    application.visitProposedBy = proposedBy;
    // A quote the API answered says whose proposal it is relative to the reader: a proposal just
    // made is the viewer's own. A quote that never said leaves it null and keeps the phone above.
    if (application.visitProposedByMe != null && status == SiteVisitStatus.proposed) {
      application.visitProposedByMe = true;
    }

    // The visit's door told the other party in its own transaction (0262).
  }

  /// Copies [askedService]'s status onto every loaded instance of the same
  /// document and repaints both request lists.
  ///
  /// The lists may hold different objects deserialized from the same document
  /// — the detail page is handed one, the feed another, "طلباتي" its own — and
  /// a status that moved on one of them must not leave the others rendering
  /// the old state.
  void _mirrorAskedServiceStatus(AskedService askedService) {
    for (final AskedService loaded in <AskedService>[
      ...askedServices,
      ...myAskedServices,
    ]) {
      if (loaded.isSameRequest(askedService)) {
        loaded.status = askedService.status;
        loaded.completedAt = askedService.completedAt;
        loaded.cancelledAt = askedService.cancelledAt;
      }
    }
    _safeEmit(CustomersAskedServices(
        askedServices,
        _completedFor(_currentAskedServicesKey),
        filter: askedServicesFilter));
    _emitMyAskedServices();
  }

  /// Accepts [application] on [askedService] — the whole decision, not a
  /// third of it.
  ///
  /// One atomic server batch moves the chosen offer to `approved`, every
  /// other pending offer to `rejected`, and the request itself to قيد التنفيذ
  /// (off the market). Then the hire index is written and both sides of the
  /// news go out: the winner is told they won, and — for the first time in
  /// this app's life — the losers are told they lost, instead of watching
  /// "عرضك قيد المراجعة" forever on a project somebody else is already
  /// building.
  ///
  /// Through the seam (H5-1b-3): D16, whose door makes the whole decision in one
  /// transaction and tells the winner and every loser itself (0259). The rivals are found by
  /// [ServiceApplication.isSameQuoteAs] — a quote from
  /// the API carries no phone, so a comparison of phones would call every quote the winner.
  ///
  /// Throws when the decision fails — the API's refusal by name as a StateError carrying its
  /// sentence; everything after it is best-effort.
  Future<void> approveApplicationFromCubit({
    required AskedService askedService,
    required ServiceApplication application,
    required List<ServiceApplication> allApplications,
  }) async {
    final List<ServiceApplication> losers = <ServiceApplication>[
      for (final ServiceApplication other in allApplications)
        if (!other.isSameQuoteAs(application) && other.isPending) other,
    ];

    lastQuoteFailureDetail = null;
    try {
      await _customerQuotes.approve(askedService, application, losers: losers);
    } on ApiException catch (e) {
      lastQuoteFailureDetail = QuoteFailure.of(e);
      throw StateError(lastQuoteFailureDetail!.sentence);
    }

    // Mutated only after the decision landed, exactly as it was made: the rivals were turned out by this hire, «لم يُختر»
    // (0479 marks them so on the server).
    application.status = ServiceApplicationStatus.approved;
    for (final ServiceApplication other in losers) {
      other.status = ServiceApplicationStatus.rejected;
      other.lostToHire = true;
    }
    askedService.status = AskedServiceStatus.inProgress;
    _mirrorAskedServiceStatus(askedService);

    // The door has told the winner and every loser already, in the decision's own transaction.
  }

  /// «رفض»: turns [application] down alone, as the site does (main2's parity sweep, rule 7). The
  /// project stays open to every other offer; D16's door tells the contractor «لم يتم قبول عرضك».
  /// Throws as [approveApplicationFromCubit] does — the API's refusal by name as a StateError
  /// carrying its sentence. The offer moves to rejected only once the decision has landed.
  Future<void> rejectApplicationFromCubit({
    required AskedService askedService,
    required ServiceApplication application,
  }) async {
    lastQuoteFailureDetail = null;
    try {
      await _customerQuotes.reject(askedService, application);
    } on ApiException catch (e) {
      lastQuoteFailureDetail = QuoteFailure.of(e);
      throw StateError(lastQuoteFailureDetail!.sentence);
    }
    application.status = ServiceApplicationStatus.rejected;
    // Refused on its own: «مرفوض», not «لم يُختر».
    application.lostToHire = false;
  }

  /// The customer's "تم إنجاز المشروع": the request moves to completed, the
  /// job lands on the hired contractor's public completed-work count, and the
  /// contractor is told.
  ///
  /// Returns `true` only when the status write landed. The count and the
  /// notification are follow-ons — best-effort, because a completed project
  /// whose count lagged is recoverable, while a "تعذر" toast over a completion
  /// that actually committed is a lie.
  Future<bool> completeAskedServiceFromCubit({
    required AskedService askedService,
    required ServiceApplication approved,
  }) async {
    final String completedAt = DateTime.now().toString();
    lastRequestFailure = null;
    try {
      // Through the seam (H4h-3): D6.
      // The API's refusals name themselves — a plan still unpaid, a schedule
      // the contractor has not accepted — and the page says which.
      await _requests.complete(askedService,
          completedAt: completedAt, title: _excerpt(askedService.serviceDetails, max: 60));
    } catch (e, s) {
      _logError('completeAskedServiceFromCubit', e, s);
      lastRequestFailure = _failureToken(e);
      return false;
    }

    askedService.status = AskedServiceStatus.completed;
    askedService.completedAt = completedAt;
    _mirrorAskedServiceStatus(askedService);

    // The completion's door credited the job (0256) and told the hire (0300) in its own
    // transaction.
    return true;
  }

  /// A-a: the close the contractor asked, accepted on the project's page (0487's project_ask_answer did request_complete's three
  /// writes and told them): the project is completed, in the page's copy and in every list, as a completion made here is.
  void projectClosedHere(AskedService askedService) {
    askedService.status = AskedServiceStatus.completed;
    askedService.completedAt = DateTime.now().toString();
    _mirrorAskedServiceStatus(askedService);
  }

  /// The customer's «إلغاء المشروع» (0390; owner, 9 Nov, item 14): every live hire on the project
  /// ends, the project closes for good, and the door tells each hired contractor. Returns `true`
  /// only when the cancel landed; a refusal leaves the project as it was, its token in
  /// [lastRequestFailure].
  Future<bool> cancelAskedServiceFromCubit(AskedService askedService) async {
    lastRequestFailure = null;
    try {
      // Through the seam: the cancel's own door.
      await _requests.cancel(askedService);
    } catch (e, s) {
      _logError('cancelAskedServiceFromCubit', e, s);
      lastRequestFailure = _failureToken(e);
      return false;
    }
    askedService
      ..status = AskedServiceStatus.closed
      ..cancelledAt = DateTime.now().toUtc().toIso8601String();
    _mirrorAskedServiceStatus(askedService);
    return true;
  }

  /// One of my projects read again by its address, its state taken into the copy the page holds
  /// and into every list. Answers whether the state moved. For the two moments the page's copy
  /// is known to lag: a completion the server refused (it may have completed the project
  /// itself), and the hire's own reads (rev22, API-ONLY O-5). One read, on an explicit action.
  Future<bool> refreshMyProjectState(AskedService askedService) async {
    if (askedService.apiId.isEmpty) return false;
    final AskedService? now = await mineDetailById(askedService.apiId);
    // Not its replacement (0511): a project replaced elsewhere answers with the NEW project's read, whose state is not this one's.
    if (now == null || now.apiId != askedService.apiId) return false;
    // A-a: the chat the close is asked in, taken from every read that names one, the state moved or not (a chat opened since is
    // how the project page learns a close waits there). A read that names none takes nothing away: a hire's chat never moves.
    if (now.hireChatId.isNotEmpty) askedService.hireChatId = now.hireChatId;
    // A report's takedown (D10 reads it to its owner, 0511): the page that held this project live is read-only from here, and a project
    // put back is live again. It moves the state like a status does, and a project page open on it repaints.
    final bool takenDownMoved = now.takenDown != askedService.takenDown;
    if (takenDownMoved) askedService.takenDown = now.takenDown;
    // MOD-CANCEL (MC-APP-PROJECT): a moderator's takedown now CANCELS the project, and says whether its owner may replace it: the page open
    // on it repaints with the plain cancelled pill and the edit, not «أُخفي بعد مراجعة بلاغ». A server before MC-S1 sends neither (false, false).
    final bool markMoved = now.cancelledByModerator != askedService.cancelledByModerator || now.replaceable != askedService.replaceable;
    if (markMoved) {
      askedService
        ..cancelledByModerator = now.cancelledByModerator
        ..replaceable = now.replaceable;
    }
    if (now.status == askedService.status && now.cancelledAt == askedService.cancelledAt) return takenDownMoved || markMoved;
    askedService
      ..status = now.status
      ..completedAt = now.completedAt
      ..cancelledAt = now.cancelledAt;
    _mirrorAskedServiceStatus(askedService);
    return true;
  }

  /// A project's state read again for whoever is looking at it, taken into the copy the page holds and into every list:
  /// the customer's own row through their own door ([refreshMyProjectState]), anyone else's through the board's (D2). For
  /// the pages that show a project's state while it can move elsewhere — a close accepted in the chat, a cancel, a hire —
  /// read again when they are shown again and when a push is heard (the owner, 12 Nov 2026: «every actions should push a
  /// notification and update the relevant page»). Answers whether the state moved; a read that fails moves nothing.
  Future<bool> refreshProjectState(AskedService project) async {
    if (project.apiId.isEmpty) return false;
    if (project.customerPhone.isNotEmpty) return refreshMyProjectState(project);
    final AskedService? now;
    try {
      now = await loadBoardProject(project.apiId);
    } catch (e, s) {
      _logError('refreshProjectState', e, s);
      return false;
    }
    // The board's read carries the state and the cancel's time, not the completion's: a time it does not carry is kept.
    if (now == null || (now.status == project.status && now.cancelledAt == project.cancelledAt)) return false;
    project
      ..status = now.status
      ..cancelledAt = now.cancelledAt;
    if (now.completedAt.isNotEmpty) project.completedAt = now.completedAt;
    _mirrorAskedServiceStatus(project);
    return true;
  }

  // `setApplicationStatusFromCubit` used to sit here: set one application to
  // any of the four statuses, one write at a time. Approval — its only caller
  // — now goes through [approveApplicationFromCubit], where the offer, its
  // rivals and the request move in one atomic batch; rejection only ever
  // happens as part of that same decision, and a contractor's own exit is
  // [withdrawOfferFromCubit]. Deleted rather than left as a door back into
  // the half-approved states the batch exists to make impossible.

  Future updateNameFromCubit(
      {required String name,
      required String phone,
      required BuildContext context}) async {
    // B2. A refusal throws, and the sheet says it.
    _adopt(await _meApi.patchMe(name: name));
    // `context.mounted`, not a `mounted` field: this is a cubit, so there is no
    // State lifecycle to check. The context belongs to whichever screen called
    // in, and that screen can be popped while the write is in flight — showing
    // a toast through a defunct element throws. The toast is courtesy.
    if (context.mounted) showDoneToast('تم تعديل الاسم', context);
  }

  /// Moves the signed-in account to another city.
  ///
  /// The profile had no way to do this at all, which made a wrong city
  /// permanent: an account created in the free-text era, or one whose
  /// `location` is empty, is invisible to every city filter and to the
  /// matching-projects fan-out, and the person it belongs to had no way to
  /// repair it from the app. Guarded by [AllCities.isPlace] because a value
  /// outside the list — the 'الكل' sentinel included — would move the account
  /// from one unmatchable state to another.
  ///
  /// B2 takes the city by the catalogue's id: a city the catalogue does not
  /// know, or a catalogue that cannot be read, stops the save rather than
  /// sending another id or none (the site's editor says the same sentence).
  /// Says its own failure — its two callers have nothing to add — and answers
  /// whether the city moved.
  Future<bool> updateLocationFromCubit(
      {required String location,
      required String phone,
      required BuildContext context}) async {
    if (!AllCities.isPlace(location)) return false;
    try {
      final int? cityId = await MeApi.cityIdFor(_places, location);
      if (cityId == null) throw StateError('no catalogue id for the city');
      _adopt(await _meApi.patchMe(cityId: cityId));
    } catch (e, s) {
      _logError('updateLocationFromCubit', e, s);
      if (context.mounted) showAlertToast(e is ApiException ? apiMessage(e) : _unsaved, context);
      return false;
    }
    // See [updateNameFromCubit] for why this is `context.mounted`.
    if (context.mounted) showDoneToast('تم تعديل المدينة', context);
    return true;
  }

  /// What an edit says when it could not resolve a word through a catalogue, or
  /// the catalogue could not be read: the site's editor's sentence (UNRESOLVED).
  static const String _unsaved = 'تعذر الحفظ، برجاء المحاولة مرة أخرى';

  /// Where the profile photo is picked from: the gallery, or a test's own file.
  Future<XFile?> Function()? pickProfilePhoto;

  /// The account's photo: picked, put up through U1, the store and U2 as every
  /// public photo is, then attached by its upload id on its own route (0235),
  /// whose answer says the address the directory now shows. A refusal throws;
  /// the page says it.
  Future updateProfileImageUrl() async {
    final XFile? xFile = await (pickProfilePhoto ?? () => ImagePicker().pickImage(source: ImageSource.gallery))();
    if (xFile == null) return;
    final PickedPhoto photo = await _uploads.uploadPublicImage(File(xFile.path));
    final String? uploadId = photo.uploadId;
    if (uploadId == null) throw StateError('the upload answered no id');
    _adopt(await _meApi.putPhoto(uploadId));
  }

  /// B3 REPLACES the trades, so each change sends the whole list, by id, resolved
  /// first: a label the catalogue does not know, or a catalogue that cannot be
  /// read, stops the write — sending the rest would remove a trade under a toast
  /// that says one was added (the site's W-2b review, F1 and F2).
  ///
  /// A held trade the app no longer offers («عامل», legal issue 19, 11 Dec 2026) is the one exception, left out of the list
  /// on purpose: the server refuses it (`trade_retired`, 0575), so keeping it would stop every change to the list.
  Future<void> _putServices(List<String> labels) async {
    final List<String> chosen = <String>{
      for (final String label in labels)
        if (label.trim().isNotEmpty && !isRetiredTrade(label)) label.trim(),
    }.toList();
    final List<int> ids = await MeApi.tradeIdsFor(_trades, chosen);
    if (ids.length != chosen.length) throw StateError('a trade the catalogue does not know');
    _adopt(await _meApi.putServices(ids));
  }

  Future addNewService({required String service, required context}) async {
    await _putServices(<String>[for (final dynamic held in currentUserModel!.services) '$held', service]);
    showToast('تمت إضافة خدمة جديدة',
        position: StyledToastPosition.top,
        duration: const Duration(seconds: 2),
        backgroundColor: Colors.green,
        textAlign: TextAlign.end,
        context: context);
  }

  /// The profile page's own read (54c, C2), by whichever address the model
  /// carries; null for an account that is not there.
  Future<UserModel?> loadProfile(String address) => _reads.fetchProfile(address);

  /// The profile page's reviews (54c).
  Future<ReviewsPage> loadReviewsPage(String address, {PageCursor? startAfter}) =>
      _reads.fetchReviews(address, startAfter: startAfter);

  /// «عرض كل الأعمال»: a page of the contractor's past works, newest first (C4).
  Future<PortfolioPage> loadPortfolioPage(String address, {PageCursor? startAfter}) =>
      _reads.fetchPortfolio(address, startAfter: startAfter);

  Future removeUserService(String service) async {
    await _putServices(<String>[
      for (final dynamic held in currentUserModel!.services)
        if ('$held' != service) '$held',
    ]);
  }

  /// A photo anyone may see — a listing's, a property's, an announcement's, a
  /// request's (H4c-2): the address, and the upload id the write routes take.
  Future<PickedPhoto> uploadPublicPhoto(File file) => _uploads.uploadPublicImage(file);

  /// A photograph held by its address alone, made the customer's own: fetched, then uploaded as
  /// [uploadPublicPhoto] uploads a picked one. «اطلب هذا» carries an idea's photograph into a new
  /// project by its address, and a new project keeps a photograph only by an upload (owner, 15 Nov
  /// 2026: «do a» — the app uploads a copy at publish).
  Future<PickedPhoto> copyPublicPhoto(String url) =>
      copyPhotoByAddress(url, upload: uploadPublicPhoto, client: photoFetch);

  /// Where [copyPublicPhoto] fetches from; null is the platform's own. A test sets it.
  http.Client? photoFetch;

  Future updateHourRateFormCubit(
      {required String rate, required BuildContext context}) async {
    _adopt(await _meApi.patchMe(hourlyRateText: rate));
    if (context.mounted) showDoneToast('تم تعديل سعر ساعة العمل', context);
  }

  Future updateUserAboutMe(String aboutMe, context) async {
    _adopt(await _meApi.patchMe(aboutMe: aboutMe));
    if (context.mounted) showDoneToast('تمت إضافة النبذة', context);
  }

  // `addCommentToWorkerFromCubit` used to sit here — a comment written into an
  // array on somebody else's user document. It had no call sites, and the
  // review it was a half of now carries the text itself. Deleted rather than
  // left as a cross-user write nothing needs.

  /// The contractor's public reply to one review on their own profile.
  ///
  /// Addressed by the review's document id, which must be the one it was READ
  /// under — migrated rows do not follow the `"{rater}|{projectDate}"` shape,
  /// and a derived id would address a document that does not exist.
  Future<void> replyToRatingFromCubit({
    required String reviewId,
    required String reply,
  }) =>
      _contractorReviews.replyTo(reviewId, reply);

  // `rateContractorFromCubit` used to sit here: rate any contractor by phone,
  // no hire checked, no project named. Nothing called it — the payment plan
  // builds its own [RateModel] and injects it — so it was an unguarded way into
  // the ratings array kept alive by nothing but its doc comment. Deleted
  // alongside the gate it would have walked straight around.

  /// Submits the signed-in contractor's documents for verification.
  ///
  /// Returns the problem to show, or `null` on success. The number's shape is
  /// checked here so an obvious typo never costs a round trip — and again by
  /// the database's own trigger (0110) — because a client-side check is a
  /// convenience, never a guarantee.
  Future<String?> submitVerificationFromCubit({
    required VerificationDocument document,
    required String documentNumber,
    File? documentPhoto,
  }) async {
    final UserModel? me = currentUserModel;
    if (me == null || me.wasCustomer) return 'التوثيق متاح للمقاولين فقط';

    final String? problem =
        VerificationRules.describeProblem(documentNumber, document);
    if (problem != null) return problem;

    return _askToBeVerified(_verificationStore, me, document, documentNumber, documentPhoto);
  }

  /// The ask (V1): the photograph first, private, then P1 naming
  /// it. Each failure in its own words — the upload's by the API's table, P1's
  /// refusals by their reason — and the answer, not a guess, is what the card
  /// then shows: pending with the note the server set, or a malformed number
  /// refused at once, whose note is this form's to say.
  Future<String?> _askToBeVerified(
      VerificationApi api, UserModel me, VerificationDocument document, String documentNumber, File? documentPhoto) async {
    // The site's sentence, whose form has always required the photograph.
    if (documentPhoto == null) return 'برجاء إرفاق صورة الوثيقة';
    final String uploadId;
    try {
      uploadId = await api.uploadDocument(documentPhoto);
    } catch (e, s) {
      _logError('submitVerificationFromCubit upload', e, s);
      return e is ApiException ? apiMessage(e) : 'تعذر رفع صورة الوثيقة، حاول مرة أخرى';
    }
    final MyVerification answer;
    try {
      answer = await api.submit(
          document: document, documentNumber: VerificationRules.normalise(documentNumber), uploadId: uploadId);
    } catch (e, s) {
      _logError('submitVerificationFromCubit', e, s);
      if (e is! ApiException) return 'تعذر إرسال الطلب، حاول مرة أخرى';
      // A 403, which apiMessage reads by its code alone; the sentence is this
      // method's own for a customer, said before anything is sent.
      if (e.reason == 'not_a_contractor') return 'التوثيق متاح للمقاولين فقط';
      // Verified meanwhile (rev11's FR23 F-1): the form was drawn from the status read when it
      // opened. The card takes the account as /me now has it, with when it was verified; a /me that
      // fails still leaves it verified, on P1's word, so the form is not offered again. The page
      // reads the status to close the form.
      if (e.code == 'conflict' && e.reason == 'already_verified') await _adoptVerified(me);
      return apiMessage(e);
    }
    _meEdits++;
    me.verificationStatus = answer.status;
    me.verificationNote = answer.note;
    _safeEmit(UserDataStates(userModel: me));
    return answer.status == VerificationStatus.rejected ? answer.note : null;
  }

  Future<void> _adoptVerified(UserModel me) async {
    try {
      final UserModel answer = await _meApi.me();
      if (answer.verificationStatus == VerificationStatus.verified) return _adopt(answer);
    } catch (e, s) {
      _logError('submitVerificationFromCubit already_verified /me', e, s);
    }
    _meEdits++;
    me
      ..verificationStatus = VerificationStatus.verified
      ..verificationNote = '';
    _safeEmit(UserDataStates(userModel: me));
  }

  /// Marks the signed-in contractor as taking on work, or not.
  ///
  /// Mutates the local model only after the write lands, so a failed call
  /// cannot leave the profile showing a state the server never accepted.
  Future<bool> setAvailabilityFromCubit(bool isAvailable) async {
    final UserModel? me = currentUserModel;
    if (me == null || me.wasCustomer) return false;
    if (me.isAvailable == isAvailable) return true;

    final UserModel answer;
    try {
      answer = await _meApi.patchMe(isAvailable: isAvailable);
    } catch (e, s) {
      _logError('setAvailabilityFromCubit', e, s);
      return false;
    }

    // Mirror onto any copy of this contractor already sitting in a loaded list,
    // so the directory does not keep showing the old badge until it refetches.
    // A directory card carries the account's id and no phone.
    for (final UserModel loaded in <UserModel>[...workers, ...workersByRating, ...ratedFiltered]) {
      if (me.apiId.isNotEmpty && loaded.apiId == me.apiId) loaded.isAvailable = answer.isAvailable;
    }
    _adopt(answer);
    return true;
  }

  /// «أعمالي السابقة»: the caller's own projects, hidden ones included, read afresh.
  Future<List<PortfolioEntry>> loadMyPortfolio() async {
    final String? who = currentUserModel?.apiId;
    final List<PortfolioEntry> read = await _portfolio.fetch();
    _myPortfolio = List<PortfolioEntry>.unmodifiable(read);
    _portfolioOf = who;
    return read;
  }

  /// B4: one project from its pictures, each already uploaded ([uploadPublicPhoto]), in the order
  /// picked, then the list read again — the server answers a count, and B5 needs the new rows'
  /// ids. A picture with no upload id stops the whole project before anything is sent: B4 takes
  /// upload ids only, never an address. A refusal is thrown, for the sheet to say.
  Future<void> addProject({required List<PickedPhoto> photos, required String title, required String note}) async {
    final List<String> uploadIds = <String>[
      for (final PickedPhoto photo in photos)
        if (photo.uploadId case final String id when id.isNotEmpty) id,
    ];
    if (uploadIds.isEmpty || uploadIds.length != photos.length) {
      throw StateError('a project takes uploaded pictures only');
    }
    await _portfolio.add(uploadIds: uploadIds, title: title, note: note);
    await _rereadPortfolio();
  }

  /// B6 (GALLERY-EDIT): [project]'s pictures set to [photos], in order, the first its cover, then
  /// the list read again. None at all is never sent — a project keeps one picture at least, and
  /// B5 removes the whole of it. A refusal is thrown, for the editor to say.
  Future<void> setProjectPhotos(PortfolioEntry project, List<PickedPhoto> photos) async {
    if (photos.isEmpty) throw StateError('a project keeps one picture at least');
    await _portfolio.setPhotos(project.id, photos);
    await _rereadPortfolio();
  }

  /// B5, then the list read again.
  Future<void> removeProject(PortfolioEntry project) async {
    await _portfolio.remove(project.id);
    await _rereadPortfolio();
  }

  /// After a write that landed: a failed re-read must not report the write as failed, so the
  /// list is left as it was and the page reads it on its next visit.
  Future<void> _rereadPortfolio() async {
    try {
      await loadMyPortfolio();
    } catch (_) {
      _portfolioOf = null;
    }
    if (currentUserModel != null) _safeEmit(UserDataStates(userModel: currentUserModel!));
  }

  /// Whether this customer already has an open project with the same text.
  ///
  /// A double-tap on "انشر طلبك", or a customer who forgot they posted last
  /// week, produces two live projects that then collect two split sets of
  /// offers — and every contractor who bids on both has wasted an evening. The
  /// check runs over the projects already loaded, so it costs nothing and
  /// simply does not fire when "طلباتي" has not been opened.
  ///
  /// Compared on folded, whitespace-collapsed text: a retyped duplicate is
  /// rarely byte-identical.
  bool hasSimilarOpenRequest(String details) {
    final String needle = normalizeArabic(
        details.trim().replaceAll(RegExp(r'\s+'), ' '));
    if (needle.isEmpty) return false;

    for (final AskedService existing in myAskedServices) {
      if (!existing.isOpen) continue;
      final String other = normalizeArabic(
          existing.serviceDetails.trim().replaceAll(RegExp(r'\s+'), ' '));
      if (other == needle) return true;
    }
    return false;
  }

  Future uploadAskedService(
      AskedService askedService, BuildContext context) async {
    // Through the seam (H4g-2): D3, which answers the project's address and
    // keeps it on the model for the edit that follows.
    askedService.apiId = await _requests.publish(askedService);
    // Telling matching contractors is the server's job, and it fires on
    // APPROVAL rather than on this write — D21's door tells the contractors it
    // fits, the first time it is published (0264). Notifying on create would have sent every matching
    // contractor to a project no admin had passed and no board would show them.
    //
    // It used to happen on the device, and the customer paid for it: up to five
    // queries and twenty-five writes before they could put their phone down.
    // Deliberately not a fallback here either — doing it in both places would
    // notify every matching contractor twice.
    // NOT mirrored into `askedServices`, which is the public browse feed.
    //
    // It used to be, and that was correct while publishing was instant. A
    // project now lands `pending` and is on nobody's feed until an admin passes
    // it — putting it in the local feed list would show the author their own
    // unreviewed project among everyone else's live ones, and every other
    // device would disagree.
    //
    // "طلباتي" reads its own collection, so it IS mirrored there, or the
    // customer submits and sees nothing at all.
    askedService.status = AskedServiceStatus.pending;
    myAskedServices.add(askedService);
    // Newest first by the INSTANT, not the string (rev, H4g): a project
    // published this session carries the phone's `DateTime.now().toString()`,
    // one read back from the API the server's ISO `postedAt`, and ' ' sorts
    // before 'T' — a string compare puts same-day projects out of order, and
    // a local stamp beside a UTC one out of step.
    myAskedServices.sort((AskedService b, AskedService a) => postedInstant(a.date).compareTo(postedInstant(b.date)));
    if (context.mounted) {
      showDoneToast('تم إرسال المشروع للمراجعة، وينشر خلال 24 ساعة', context);
    }

    _emitMyAskedServices();
  }

  /// Files one round of a negotiation, from either side.
  ///
  /// The whole design rests on one rule: **a round never changes `status`.**
  /// That left the never-self-approve clause in `firestore.rules` exactly as
  /// written and `onApplicationApproved` asleep, and keeps "the customer
  /// accepted" meaning the one thing it has always meant — the approval batch.
  /// A contractor "accepting" a counter is them re-filing their own offer at
  /// that number, still pending, with an `accepted` round attached.
  ///
  /// Returns the round that was filed, or null when the write failed.
  ///
  /// [stages] (0489; the owner, 18 Nov 2026): the contractor's milestones re-split to the round's price, filed WITH the
  /// round — each one's key and amount only (0512). Sent only on the contractor's own counter or acceptance; a customer's are
  /// never sent (the door answers 404). [lineAmounts]: the same for the offer's parts, by 1-based place.
  ///
  /// [seenRounds]: how many rounds the page that is sending had read — the door's stale-page check (`talk_moved`, 0512). Left
  /// out, it is the number [application] carries now, which is what that page last read: the card's own answers file with the
  /// object the page drew. A sheet that stays open while the page reads again hands the number it OPENED on.
  ///
  /// A round carries no days (the door writes none, 0512): the offer's days follow its dates.
  ///
  /// Once the server took the round, [application] is brought to what the door made of it: the round on its thread, and
  /// the price the door moves — the contractor's own new price, or any price agreed — and the milestones and parts sent.
  Future<QuoteRound?> fileQuoteRound({
    required AskedService askedService,
    required ServiceApplication application,
    required RoundKind kind,
    num price = 0,
    String note = '',
    List<ProposedStage>? stages,
    List<num>? lineAmounts,
    int? seenRounds,
  }) async {
    final UserModel? me = currentUserModel;
    if (me == null) return null;

    final bool amCustomer = me.phone == askedService.customerPhone;
    if (!amCustomer && me.phone != application.contractorPhone) return null;
    // A counter is filed only in the filer's turn (O-3, the door's
    // `round_turn`). An acceptance and a decline each answer the OTHER side's
    // counter, and are filed only while that counter is the latest round. The
    // door takes an acceptance only of the other side's latest counter (0263,
    // 0265, and 0358's TURN-c: `accept_answers_counter`, 409
    // nothing_to_accept; rev22's TURN F-1), and a decline the same way
    // (0356: `decline_answers_counter`, 409 nothing_to_decline; rev11's FR17
    // T-b).
    final RoundBy side = amCustomer ? RoundBy.customer : RoundBy.contractor;
    final bool mayFile;
    switch (kind) {
      case RoundKind.counter:
        mayFile = application.canCounterAs(side);
        break;
      // The 20th round can only be an answer (0512): an answer is asked by `canAnswer`, never by `canCounter`.
      case RoundKind.accepted:
        mayFile = application.canAnswer && application.awaitingRoundFrom == side;
        break;
      case RoundKind.declined:
        mayFile = application.canAnswer && application.awaitingRoundFrom == side;
        break;
    }
    if (!mayFile) return null;

    final QuoteRound round = QuoteRound(
      by: side,
      kind: kind,
      price: _safeMoney(price),
      note: clampRoundNote(note),
      at: DateTime.now().toString(),
    );

    final NegotiationStatus next;
    switch (kind) {
      case RoundKind.counter:
        next = NegotiationStatus.countered;
        break;
      case RoundKind.accepted:
        next = NegotiationStatus.agreed;
        break;
      case RoundKind.declined:
        next = NegotiationStatus.declined;
        break;
    }

    final bool carriesLists = side == RoundBy.contractor && kind != RoundKind.declined;
    final List<ProposedStage>? sentStages = carriesLists && stages != null ? <ProposedStage>[...stages] : null;
    final List<num>? sentLines = carriesLists && lineAmounts != null ? <num>[...lineAmounts] : null;
    // The counter an acceptance answers, read before the round joins the thread: its price is what is agreed.
    final QuoteRound? answered = application.latestRound;
    final int read = seenRounds ?? application.rounds.length;

    lastQuoteFailure = null;
    lastQuoteFailureDetail = null;
    try {
      // Through the seam (H5-1d): D15.
      await _negotiation.fileRound(askedService, application, round, next,
          stages: sentStages, lineAmounts: sentLines, seenRounds: read);
    } on ApiException catch (e, s) {
      _logError('fileQuoteRound', e, s);
      lastQuoteFailureDetail = QuoteFailure.of(e);
      lastQuoteFailure = lastQuoteFailureDetail!.sentence;
      return null;
    } catch (e, s) {
      _logError('fileQuoteRound', e, s);
      return null;
    }

    // The round's door told the other party in its own transaction (0262). The mirror, as the door moved the row (0489):
    // the contractor's own price, or the one agreed, becomes the offer's; a customer's counter moves nothing but the thread.
    application.rounds.add(round);
    application.negotiation = next;
    final QuoteRound? moves = kind == RoundKind.accepted
        ? answered
        : (kind == RoundKind.counter && side == RoundBy.contractor ? round : null);
    if (moves != null && moves.price > 0) application.price = moves.price;
    if (sentStages != null) {
      application.proposedStages
        ..clear()
        ..addAll(sentStages);
    }
    if (sentLines != null && sentLines.length == application.priceLines.length) {
      final List<QuotePriceLine> before = <QuotePriceLine>[...application.priceLines];
      application.priceLines
        ..clear()
        ..addAll(<QuotePriceLine>[
          for (int i = 0; i < before.length; i++) QuotePriceLine(label: before[i].label, amount: sentLines[i], legacy: before[i].legacy),
        ]);
    }
    return round;
  }

  /// Runs one write of the offer's other doors for [application] (the caller's own quote on [askedService]): the cubit's own
  /// guards first (it is the contractor's own quote, and still pending), then the store; on the API's refusal the sentence is
  /// kept in [lastQuoteFailure] and the status, code and reason in [lastQuoteFailureDetail]. Null on a refusal. On success the
  /// offer's steps are brought to what the door answered; the rest of the offer is the server's to say, and the page reads it
  /// again.
  Future<List<OfferChange>?> _editOffer(AskedService askedService, ServiceApplication application, String door,
      Future<List<OfferChange>> Function() write, void Function() mirror) async {
    final UserModel? me = currentUserModel;
    if (me == null) return null;
    if (me.phone != application.contractorPhone || application.status != ServiceApplicationStatus.pending) return null;
    lastQuoteFailure = null;
    lastQuoteFailureDetail = null;
    final List<OfferChange> changes;
    try {
      changes = await write();
    } on ApiException catch (e, s) {
      _logError(door, e, s);
      lastQuoteFailureDetail = QuoteFailure.of(e);
      lastQuoteFailure = lastQuoteFailureDetail!.sentence;
      return null;
    } catch (e, s) {
      _logError(door, e, s);
      return null;
    }
    application.changes
      ..clear()
      ..addAll(changes);
    mirror();
    return changes;
  }

  /// One move in the offer's schedule talk, by either side (0514): «موعد جديد», or «قبول» / «رفض» to the other side's waiting proposal.
  /// The cubit's own guards first (the viewer is one of the two sides, and the offer is pending), then the store; on the API's refusal the sentence is kept in [lastQuoteFailure] and the
  /// status, code and reason in [lastQuoteFailureDetail], as every offer door does. Returns the offer's whole talk after the write, or null on a
  /// refusal, and brings [application]'s rows to it (the dates an acceptance moved are the server's to say: the page reads again).
  Future<List<ScheduleRound>?> fileScheduleMove({
    required AskedService askedService,
    required ServiceApplication application,
    required ScheduleDraft draft,
  }) async {
    final UserModel? me = currentUserModel;
    if (me == null) return null;
    final bool amCustomer = me.phone == askedService.customerPhone;
    if (!amCustomer && me.phone != application.contractorPhone) return null;
    // Only a pending offer has a schedule to talk over; the turn, the cap and the other side's proposal are the sheets' to offer and the door's to
    // refuse by name (a stale page meets a 409 and reads again), so no rule is copied here to drift from it.
    if (!application.isPending) return null;
    lastQuoteFailure = null;
    lastQuoteFailureDetail = null;
    final List<ScheduleRound> rows;
    try {
      rows = await _scheduleMoves.moveSchedule(askedService, application, draft);
    } on ApiException catch (e, s) {
      _logError('fileScheduleMove', e, s);
      lastQuoteFailureDetail = QuoteFailure.of(e);
      lastQuoteFailure = lastQuoteFailureDetail!.sentence;
      return null;
    } catch (e, s) {
      _logError('fileScheduleMove', e, s);
      return null;
    }
    application.schedule
      ..clear()
      ..addAll(rows);
    return rows;
  }

  /// «حدد السعر» (0513): the contractor gives the offer the price, the period, the milestones or the parts it was sent without,
  /// in one call, after the site visit. NOT a round: the talk keeps its twenty and its turn. Returns the offer's whole list of
  /// steps, or null on a refusal ([lastQuoteFailure], [lastQuoteFailureDetail]). A price the call set is mirrored onto
  /// [application].
  Future<List<OfferChange>?> setOfferPrice({
    required AskedService askedService,
    required ServiceApplication application,
    required OfferPriceDraft draft,
  }) =>
      _editOffer(askedService, application, 'setOfferPrice', () => _offerEdits.setPrice(askedService, draft), () {
        if (draft.price != null && draft.price! > 0) application.price = draft.price!;
      });

  /// «تحديث التفاصيل» (0513): the offer's message, warranty, milestone names or part names, changed after it was sent; each save
  /// is a step the customer is told of. NO start date and NO amount: the draft cannot carry them. Returns the offer's steps, or
  /// null on a refusal.
  Future<List<OfferChange>?> setOfferDetails({
    required AskedService askedService,
    required ServiceApplication application,
    required OfferDetailsDraft draft,
  }) =>
      _editOffer(askedService, application, 'setOfferDetails', () => _offerEdits.setDetails(askedService, draft), () {});

  /// The one amounts-only re-split of an AGREED offer whose milestones (or parts) do not add up to the agreed price (0513): the
  /// amounts by key and by place, no round, no new price. Returns the offer's steps, or null on a refusal.
  Future<List<OfferChange>?> resplitOffer({
    required AskedService askedService,
    required ServiceApplication application,
    List<StageAmount>? stageAmounts,
    List<num>? lineAmounts,
  }) =>
      _editOffer(askedService, application, 'resplitOffer',
          () => _offerEdits.resplit(askedService, stageAmounts: stageAmounts, lineAmounts: lineAmounts), () {});

  /// The NEW project the last [updateAskedServiceFromCubit] made, as the server holds it (pending, its own address and date), for the
  /// page that saved to open; null before any save, and after one whose new project could not be read (the list then drops the
  /// old project and the next read of «مشاريعي» brings the new one).
  AskedService? lastReplacement;

  /// True when [lastReplacement] was learned by READING, after the save's answer never came (a timeout, a server fault): the
  /// replacement had gone through. The page then says «تم الإرسال», not the save's own line (APP-FAIL-TIMEOUT, 0511).
  bool lastReplacementRecovered = false;

  /// «عدّل وأعد الإرسال» (D4, 0511; the owner, 23 Nov 2026): saves an edited project a moderator refused or took down — which MAKES A
  /// NEW PROJECT and deletes the old one, in one transaction. Nobody edits any other project; the door answers `edit_locked`.
  ///
  /// The old entry leaves the lists and the new project takes its place (keyed by its own address; the old address answers
  /// «not found» from now on), so «مشاريعي» shows one card, the new one, waiting for review, and the page that saved opens it
  /// through [lastReplacement]. The in-memory copies change only after the write lands, as every sibling here does: a card that
  /// shows the new project whether or not the write succeeded is a card that lies about what the server holds.
  ///
  /// Every moderator is told of the new project, and the old project's contractors are told it was deleted, by the door — in
  /// the one transaction. A stale form meets `edit_locked` or `edit_hired`; the page reads the project again on every 409,
  /// never on the 429 (`replace_limit`).
  Future<bool> updateAskedServiceFromCubit(
    AskedService edited,
    BuildContext context,
  ) async {
    final UserModel? me = currentUserModel;
    if (me == null) return false;
    if (edited.customerPhone != me.phone) return false;
    lastRequestFailure = null;
    lastRequestError = null;
    lastReplacement = null;
    lastReplacementRecovered = false;
    try {
      // Through the seam (H4g-2): D4, which answers the NEW project's address.
      final String newId = await _requests.updateContent(edited);
      // The new project as the server holds it: its own date, its status, its address. Not read = not swapped in; the old one leaves
      // either way, because it is deleted.
      final AskedService? made = await mineDetailById(newId);
      lastReplacement = made;
      _swapReplacement(edited, made);
      return true;
    } catch (e, s) {
      _logError('updateAskedServiceFromCubit', e, s);
      if (e is ApiException) {
        // NO ANSWER (a timeout, a server fault): the replacement may have gone through (APP-FAIL-TIMEOUT, 0511). The app READS BEFORE
        // IT SPEAKS: the old address answers 404 naming its replacement when it did, and the owner's read follows it to the new
        // project; the save is then a success, and the page opens the new project. Anything else — the old project itself, or nothing
        // — is the error's own sentence.
        if (e.isNetwork || e.status >= 500) {
          final AskedService? replaced = await _replacementAfterNoAnswer(edited);
          if (replaced != null) {
            lastReplacement = replaced;
            lastReplacementRecovered = true;
            _swapReplacement(edited, replaced);
            return true;
          }
        } else if (e.status == 409) {
          // EVERY 409 READS AGAIN (the project is not what the page held: put back, hired, already replaced), and NEVER A 429 (a wait,
          // not a change). One read of the project, taken into the copy the page holds and the lists.
          await refreshMyProjectState(edited);
        }
      }
      // The form says why, in its own line (H4g-2) — the toast that used to
      // go here said only that, and the form then closed on top of it.
      lastRequestFailure = _failureToken(e);
      lastRequestError = e is ApiException ? e : null;
      return false;
    }
  }

  /// The old project leaves both lists and its replacement, when it could be read, takes its place in «مشاريعي»'s (newest first).
  void _swapReplacement(AskedService edited, AskedService? made) {
    for (final List<AskedService> list in <List<AskedService>>[askedServices, myAskedServices]) {
      // By the project's address, as every sibling loop here compares (O-4).
      list.removeWhere((AskedService s) => s.isSameRequest(edited));
    }
    if (made != null) {
      myAskedServices.removeWhere((AskedService s) => s.isSameRequest(made));
      myAskedServices.add(made);
      myAskedServices.sort((AskedService b, AskedService a) => postedInstant(a.date).compareTo(postedInstant(b.date)));
    }
    _safeEmit(CustomersAskedServices(askedServices, _completedFor(_currentAskedServicesKey), filter: askedServicesFilter));
    _emitMyAskedServices();
  }

  /// The replacement of [edited] when a save that got no answer had made it: the owner's read of the OLD address follows `replacedBy`
  /// once, so a project answering with another address than the one asked is its replacement. Null when it answers itself, answers
  /// nothing, or the read fails.
  Future<AskedService?> _replacementAfterNoAnswer(AskedService edited) async {
    if (edited.apiId.isEmpty) return null;
    final AskedService? now = await mineDetailById(edited.apiId);
    return now != null && now.apiId != edited.apiId ? now : null;
  }

  /// Returns `true` only when the delete landed.
  Future<bool> deleteAskedService(AskedService askedService) async {
    lastRequestFailure = null;
    // The withdrawal's door tells the applicants itself, in its own transaction
    // and BEFORE it withdraws (0300).
    try {
      // Through the seam (H4h-3): D7.
      await _requests.withdraw(askedService);
      // By the project's address: by phone and date, a withdrawal also took
      // its twin posted in the same transaction off both lists (O-4).
      askedServices.removeWhere((AskedService s) => s.isSameRequest(askedService));
      myAskedServices.removeWhere((AskedService s) => s.isSameRequest(askedService));
      _safeEmit(CustomersAskedServices(askedServices, _completedFor(_currentAskedServicesKey),
          filter: askedServicesFilter));
      _emitMyAskedServices();

      return true;
    } catch (e, s) {
      _logError('deleteAskedService', e, s);
      lastRequestFailure = _failureToken(e);
      return false;
    }
  }
}

/// One money figure the cubit will hand to the API: finite, non-negative,
/// capped at the same ceiling the API enforces (D13's `maximum`).
num _safeMoney(num value) {
  if (!value.isFinite || value <= 0) return 0;
  return value > kMaxQuotePrice ? kMaxQuotePrice : value;
}

/// What [UsersCubit._readFromTop] read: the rows, whether any request was answered, and whether the list ended.
class _ReadAgain<T> {
  const _ReadAgain(this.rows, {required this.landed, required this.exhausted});

  final List<T> rows;
  final bool landed;
  final bool exhausted;
}

/// One request of a read again ([UsersCubit._readFromTop]): its rows by id, and whether the list ended there.
typedef _Asked<T> = ({List<(String, T)> rows, bool exhausted});
