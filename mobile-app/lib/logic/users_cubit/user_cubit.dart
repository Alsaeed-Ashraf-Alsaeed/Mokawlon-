// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:io';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_config.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/secure_token_store.dart';
import 'package:real_state/data/api/contractors_api.dart';
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/api/ideas_api.dart';
import 'package:real_state/data/api/ideas_reads.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/quotes_api.dart';
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/api/reviews_api.dart';
import 'package:real_state/data/web_services/users_firestore/contractor_reviews_firestore.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/requests_api.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/api/requests_writes.dart';
import 'package:real_state/data/api/uploads_api.dart';
import 'package:real_state/data/api/verification_api.dart';
import 'package:real_state/data/arabic_text.dart';
import 'package:real_state/data/text_cut.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/models/verification.dart';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';
import 'package:image_picker/image_picker.dart';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/data/models/project.dart';
import 'package:real_state/logic/users_cubit/goods_dedupe.dart';

import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/web_services/users_firestore/reviews_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/session.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/firebase_storage.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:path/path.dart';
import 'package:real_state/shared.dart';

import '../../data.dart';

import '../../data/models/asked_service_model.dart';
import '../../data/models/company_model.dart';
import '../../data/models/rate__model.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../main.dart';
import '../../data/posted_since.dart';

class UsersCubit extends Cubit<UserStates> {
  UsersCubit({NotificationsFirestore? notificationsFirestore})
      : _notifications = notificationsFirestore ?? NotificationsFirestore(),
        super(UserInitialStates()) {
    BlockedUsers.instance.serverListChanged.addListener(_onServerListChanged);
  }

  @override
  Future<void> close() {
    BlockedUsers.instance.serverListChanged.removeListener(_onServerListChanged);
    return super.close();
  }
  UsersFirestore usersFirestore = UsersFirestore();

  /// The directory feed: the API when the build names one, else the same
  /// `usersFirestore` the writes use. A test sets [contractorsReads] (or
  /// `usersFirestore`) BEFORE the first feed call — the choice is made once,
  /// on first use, because tests inject after construction.
  ContractorsReads? contractorsReads;
  ContractorsReads? _readsChosen;
  ContractorsReads get _reads => _readsChosen ??=
      contractorsReads ?? (ApiConfig.enabled ? ContractorsApi.fromEnvironment() : usersFirestore);

  /// The ideas gallery (C7 on the API build), chosen as the directory is.
  IdeasReads? ideasReads;
  IdeasReads? _ideasChosen;
  IdeasReads get _ideas => _ideasChosen ??=
      ideasReads ?? (ApiConfig.enabled ? IdeasApi.fromEnvironment() : usersFirestore);
  UserModel? currentUserModel;
  Storage storage = Storage();

  /// Where a picked public photo goes (H4c-2): the API's U1/U2 when the build
  /// names one, else the same `storage` the writes use — chosen once, on first
  /// use, like [contractorsReads], because tests inject after construction.
  PhotoUploads? photoUploads;
  PhotoUploads? _uploadsChosen;
  PhotoUploads get _uploads => _uploadsChosen ??= photoUploads ??
      (ApiConfig.enabled
          ? ApiPhotoUploads(UploadsApi(ApiClient.fromEnvironment(tokens: SecureTokenStore())))
          : FirebasePhotoUploads(storage));

  /// Where a customer's project is written, and their own projects read
  /// (H4g-2): the API's D3/D4 and D9/D10 when the build names one, else the
  /// same `usersFirestore` — chosen once, on first use, like [contractorsReads].
  RequestsWrites? requestsWrites;
  RequestsOwnerReads? requestsOwner;
  RequestsWrites? _requestsWritesChosen;
  RequestsOwnerReads? _requestsOwnerChosen;
  RequestsWrites get _requests => _requestsWritesChosen ??=
      requestsWrites ?? (ApiConfig.enabled ? RequestsWritesApi.fromEnvironment() : usersFirestore);
  RequestsOwnerReads get _mine => _requestsOwnerChosen ??=
      requestsOwner ?? (ApiConfig.enabled ? RequestsOwnerApi.fromEnvironment() : usersFirestore);

  /// A contractor's own quote (H5-1b-3): the API's D12/D13 when the build names one, else the same
  /// `usersFirestore` — chosen once, on first use, like [contractorsReads]. What a filing sets off
  /// besides the write is asked of the store (`ContractorQuotes`), never of the build.
  ContractorQuotes? contractorQuotes;
  ContractorQuotes? _quotesChosen;
  ContractorQuotes get _quotes => _quotesChosen ??= contractorQuotes ?? _contractorQuoteStore();

  /// Whether this build's quote store negotiates — rounds and site visits — so a page offers them
  /// only where they reach a store (`ContractorQuotes.negotiates`). One store answers both sides of
  /// the quotes on each build, so this is the customer's side's answer too.
  bool get quotesNegotiate => _quotes.negotiates;

  /// The customer's side of the quotes on their own project (H5-1b-3): the API's D11/D16 when the
  /// build names one, else the same `usersFirestore` — chosen once, on first use, like
  /// [contractorQuotes]. Whether a hire is told to the applicants besides is asked of the store
  /// (`CustomerQuotes.tellsTheApplicants`), never of the build.
  CustomerQuotes? customerQuotes;
  CustomerQuotes? _customerQuotesChosen;
  CustomerQuotes get _customerQuotes => _customerQuotesChosen ??= customerQuotes ?? _customerQuoteStore();

  /// One `QuotesApi` for both sides of the quotes on an API build, made on first use.
  QuotesApi? _quotesApiMade;
  QuotesApi get _quotesApi => _quotesApiMade ??= QuotesApi.fromEnvironment();

  // Written as `if`s, not conditionals: each store implements both quote seams, so a conditional
  // between the two types as neither.
  ContractorQuotes _contractorQuoteStore() {
    if (ApiConfig.enabled) return _quotesApi;
    return usersFirestore;
  }

  CustomerQuotes _customerQuoteStore() {
    if (ApiConfig.enabled) return _quotesApi;
    return usersFirestore;
  }

  /// A quote's negotiation (H5-1d): the API's D15/D17 when the build names one, else the same
  /// `usersFirestore` — the same one store as both sides of the quote. Whether the other party is
  /// told besides is asked of the store (`QuoteNegotiation.tellsTheOtherParty`).
  QuoteNegotiation? quoteNegotiation;
  QuoteNegotiation? _negotiationChosen;
  QuoteNegotiation get _negotiation => _negotiationChosen ??= quoteNegotiation ?? _negotiationStore();

  QuoteNegotiation _negotiationStore() {
    if (ApiConfig.enabled) return _quotesApi;
    return usersFirestore;
  }

  /// Why the last round was refused, as its sentence — set by [fileQuoteRound] when it answers
  /// null for a refusal the store named (the API's: a full negotiation, nothing to accept, a quote
  /// no longer undecided). Null when the refusal named nothing.
  String? lastQuoteFailure;

  /// The public projects board (H5-0b): the API's D1/D2 when the build names one, else the same
  /// `usersFirestore` — chosen once, on first use, like [contractorsReads]. Where the two answer
  /// differently, and why, is listed on `RequestsReads`.
  RequestsReads? requestsReads;
  RequestsReads? _requestsReadsChosen;
  RequestsReads get _board => _requestsReadsChosen ??=
      requestsReads ?? (ApiConfig.enabled ? RequestsApi.fromEnvironment() : usersFirestore);

  /// Whether the board has a closed tab — the one place a board page asks before offering
  /// «المغلقة» (`RequestsReads.holdsClosed`, divergence 1); «الكل» is [boardHoldsAll]'s.
  bool get boardHoldsClosed => _board.holdsClosed;

  /// Whether the board answers «الكل» (`RequestsReads.holdsAll`): Firestore's does, the API's two
  /// tabs do not (0317).
  bool get boardHoldsAll => _board.holdsAll;

  /// Why the last project write was refused, as the token `writeFailureText`
  /// words — the server's `reason` or `code` on the API, the exception's code
  /// prefixed `firestore-` on Firestore. Set by each project write that
  /// answers false — the edit, the details' edit, open or closed, the
  /// completion, the withdrawal — so the page can say why rather than only that.
  String? lastRequestFailure;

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

  /// One of my projects, whole, for the edit form (H4g-2): on the API with the
  /// uploads behind both galleries and the fields the form does not show; on
  /// Firestore the document, which is whole by construction. Null when it is
  /// not mine, or could not be read — the page says so and does not open a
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

  /// Writes inbox documents, which is also what triggers push delivery — see
  /// [NotificationEvents]. Held here rather than reached for through a
  /// `BuildContext` because the flows below already own the facts a
  /// notification needs (who acted, on whose request), and a cubit that had to
  /// be handed a context to announce its own writes would leave every caller
  /// free to forget.
  final NotificationsFirestore _notifications;

  /// Reviews live in their own subcollection with their own rules; see
  /// [ReviewsFirestore] for why they are not part of [UsersFirestore].
  final ReviewsFirestore reviewsFirestore = ReviewsFirestore();

  /// The project page's review of the hired contractor (H6): the API's F1/F2 when the build names
  /// one, else [reviewsFirestore] — chosen once, on first use, like the quote stores. Which quotes
  /// it can address is the store's answer (`ProjectReviews.canAddress`).
  ProjectReviews? projectReviews;
  ProjectReviews? _projectReviewsChosen;
  ProjectReviews get _projectReviews => _projectReviewsChosen ??= projectReviews ?? _projectReviewStore();

  /// One `ReviewsApi` for both review seams on an API build, made on first use.
  ReviewsApi? _reviewsApiMade;
  ReviewsApi get _reviewsApi => _reviewsApiMade ??= ReviewsApi.fromEnvironment();

  ProjectReviews _projectReviewStore() {
    if (ApiConfig.enabled) return _reviewsApi;
    return reviewsFirestore;
  }

  /// The profile page's review of a contractor (H6-2): B7 and F1 by the contractor's account when
  /// the build names an API, else the hire index, the review and the project read from Firestore
  /// by phone — the reads the page used to make itself. Chosen once, on first use, like the rest.
  ContractorReviews? contractorReviews;
  ContractorReviews? _contractorReviewsChosen;
  ContractorReviews get _contractorReviews =>
      _contractorReviewsChosen ??= contractorReviews ?? _contractorReviewStore();

  ContractorReviews _contractorReviewStore() {
    if (ApiConfig.enabled) return _reviewsApi;
    return FirestoreContractorReviews(users: usersFirestore, reviews: reviewsFirestore, customerPhone: () => phone);
  }

  /// Every store above, chosen, by the field a test hands one in through — for the tests that pin
  /// each choice in each build: `test/firestore_build_choices_test.dart` in the ordinary run, and
  /// `test/api_build/store_choices.dart` in the API build's. Reading it makes every choice, as
  /// first use would.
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
        'projectReviews': _projectReviews,
        'contractorReviews': _contractorReviews,
        // Firebase files an ask through `usersFirestore` (and `storage` for the photograph).
        'verification': _verification ?? usersFirestore,
      };

  /// Whether this build's review store can ask about [contractor] yet — by phone on Firestore, by
  /// account on the API. The profile page asks for the standing only once it can.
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

  /// Writes the customer's review of [contractor] for [standing]'s project and returns it as the
  /// store serves it back. Throws `AlreadyReviewedException` as both stores name it; the API's
  /// other refusals arrive as the `ApiException` itself, for the page to word (as [reviewQuote]).
  Future<RateModel> reviewContractor(UserModel contractor, HireStanding standing, RateModel review) =>
      _contractorReviews.reviewContractor(contractor, standing, review);

  /// Whether this build's review store can address [quote]'s contractor — by phone on Firestore,
  /// by account on the API — so the page offers the review only where it can be written.
  bool canReviewQuote(ServiceApplication quote) => _projectReviews.canAddress(quote);

  /// Where the signed-in customer stands on reviewing [quote]'s contractor for [project] — written,
  /// and may write (F2's two answers on the API).
  Future<ReviewStanding> reviewStandingOn(AskedService project, ServiceApplication quote) =>
      _projectReviews.standingOn(project, quote);

  /// Writes the customer's review of [quote]'s contractor for [project] (F1 on the API). Throws
  /// `AlreadyReviewedException` as both stores name it. The API's other refusals — no hire on this
  /// project — arrive as the `ApiException` itself, which the page words through `apiMessage`: a
  /// StateError would be read as a sentence, and Firestore's own StateErrors here are English.
  Future<void> reviewQuote(AskedService project, ServiceApplication quote, RateModel review) =>
      _projectReviews.review(project, quote, review);

  /// Phone number of the signed-in user, or `''` for a guest.
  ///
  /// Not `late`: guests never pass through [getCurrentUserData], so a `late`
  /// field made every guest-triggered action throw `LateInitializationError`.
  ///
  /// **Reads the Firebase session first, and only falls back to the phone this
  /// cubit was handed.** They are the same value in the ordinary case and
  /// different in the one that matters: a session that expired or never minted
  /// leaves `SharedPreferences` holding a phone the database will not accept.
  /// Every write this build makes is checked against `request.auth.uid`, so the
  /// wrong one is not an error the user can act on — it is a button that does
  /// nothing. The fallback keeps guests and the pre-session paths working
  /// exactly as before.
  String get phone {
    final String? uid = Session.phone;
    if (uid != null && uid.isNotEmpty) return uid;
    return _storedPhone;
  }

  set phone(String value) => _storedPhone = value;

  String _storedPhone = '';

  List<UserModel> workers = [];
  List<UserModel> workersByRating = [];
  List<AskedService> askedServices = [];
  List<GoodModel> goods = [];

  /// How long a loaded first page is reused before it is re-read.
  ///
  /// The home screen fires goods + asked services + top-rated workers on every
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
  /// Guarded per list *family* ('goods', 'workers', ...), not per cache key:
  /// every filter of a family appends into one shared list, so two filters
  /// loading concurrently is exactly the corruption this map exists to stop.
  /// Keyed by filter it could not see it — a filter flip while page 2 of the
  /// old filter was in flight let the old response `addAll` into the freshly
  /// cleared list and render under the new filter's label. The freshness and
  /// completion maps stay keyed by the full filter key; only the mutual
  /// exclusion is family-wide.
  final Map<String, Completer<void>> _inFlight = <String, Completer<void>>{};

  String? _goodsKey;

  /// Keeps reposts out of [goods] as it paginates. See [GoodsDedupe].
  final GoodsDedupe _goodsSeen = GoodsDedupe();

  String? _workersKey;

  /// The directory's filter as [_workersKey] names it, to read it again by.
  String? _workersService;
  String? _workersCity;
  static const String _ratingsKey = 'workersByRating';
  static const String _askedServicesKey = 'askedServices';

  /// The signed-in user's phone, or a clear failure for guests.
  String get _currentPhone {
    if (phone.isEmpty) {
      throw StateError(
        'No signed-in user: this action is not available to guests.',
      );
    }
    return phone;
  }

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
  /// Firebase failures surface their code (`permission-denied`, `unavailable`,
  /// `unauthenticated`, ...) so the UI can map them to copy; anything else
  /// falls back to the exception text.
  static String _describeError(Object error) {
    if (error is FirebaseException) {
      return error.code;
    }
    // The server's refusal by its name (H4g-2): the `reason` a conflict
    // carries (`unknown_trade`, `duplicate_request`) or else the code — what
    // `kApiMessages` keys on, as the other cubits describe it.
    if (error is ApiException) return error.reason ?? error.code;
    return error.toString();
  }

  /// [lastRequestFailure]'s token: [_describeError]'s, with Firestore's code in a namespace of its
  /// own — the API answers some of the same words (`unavailable`), and the pages word it through
  /// `writeFailureText`, which has to know whose it is (R22-P45-3).
  static String _failureToken(Object error) =>
      error is FirebaseException ? 'firestore-${error.code}' : _describeError(error);

  static void _logError(String operation, Object error, StackTrace stackTrace) {
    debugPrint('UsersCubit.$operation failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }

  /// The signed-in account's own profile on the API build (55b): B1, never a
  /// `users/{phone}` document, which a new API-only account does not have.
  MeApi? meApi;

  /// A contractor's own verification on the API build (V1): the private upload
  /// and P1 to ask, P2 for a rejection's note. Null on the Firebase build, which
  /// files through `storage` and `usersFirestore` as it always has. Chosen once,
  /// on first use, like [contractorsReads].
  VerificationApi? verificationApi;
  VerificationApi? _verificationChosen;
  VerificationApi? get _verification =>
      verificationApi ?? (ApiConfig.enabled ? _verificationChosen ??= VerificationApi.fromEnvironment() : null);

  /// Whether this build's ask needs the document's photograph: P1 takes no ask
  /// without an upload, so the API build's form requires what Firebase's only
  /// encourages.
  bool get verificationNeedsPhoto => _verification != null;

  Future<UserModel?> getCurrentUserData(phone) async {
    if (!isGuestUser) {
      this.phone = phone;
      if (ApiConfig.enabled || meApi != null) {
        meApi ??= MeApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));
        final ({UserModel user, bool listed, bool elevated}) me = await meApi!.meAndStanding();
        currentUserModel = me.user;
        // B1 is the authority on the moderator's standing at every load, both
        // ways; it says no time, so a yes is held for A7's twelve hours (see
        // ModeratorSession).
        ModeratorSession.instance.standing(listed: me.listed, elevated: me.elevated);
        await _readRejectionNote(currentUserModel!);
      } else {
        currentUserModel = await usersFirestore.gettUserDataByPhone(phone);
      }

      _safeEmit(UserDataStates(
        userModel: currentUserModel!,
      ));
      return currentUserModel!;
    }
    return null;
  }

  /// B1 says where a contractor's verification stands and not the note; on a
  /// rejection the note is what tells them what to fix, so the API build reads it
  /// from P2 then — and only then: one request, for a rejected contractor alone.
  /// A read that fails leaves the card without the note rather than failing the
  /// profile.
  Future<void> _readRejectionNote(UserModel me) async {
    final VerificationApi? api = _verification;
    if (api == null || me.wasCustomer || me.verificationStatus != VerificationStatus.rejected) return;
    try {
      final MyVerification? mine = await api.mine();
      if (mine != null && mine.status == VerificationStatus.rejected) me.verificationNote = mine.note;
    } catch (e, s) {
      _logError('getCurrentUserData P2', e, s);
    }
  }

  /// The "posted within" window the marketplace is narrowed to.
  PostedSince goodsSince = kAnyTime;

  Future paginateAllGoods(
      {bool? wasLargeEquipment,
      bool? reset,
      String? location,
      PostedSince? since}) async {
// this as the swich can return a false while the conditions in the pagintae methode is
// based on the if the variable is null or not ;
    final bool? equipmentFilter =
        wasLargeEquipment == false ? null : wasLargeEquipment;
    // Normalised here rather than at the call site: the page's ternary was the
    // only thing standing between the sentinel and a
    // `where('location', isEqualTo: 'الكل')` that matches nothing, and this is
    // a public method. Done before the key so 'الكل' and "no filter" are one
    // cache entry, not two.
    final String? wantedCity = AllCities.placeOrNull(location);
    final PostedSince wantedSince = since ?? goodsSince;
    goodsSince = wantedSince;
    final String key =
        'goods|$equipmentFilter|$wantedCity|${wantedSince.days}';

    await _awaitInFlight('goods');

    final bool filterChanged = _goodsKey != null && _goodsKey != key;
    final bool wantsFirstPage =
        reset == true || filterChanged || goods.isEmpty;

    // Same filter, recently loaded, and not an explicit refresh: serve what is
    // already in memory.
    //
    // `reset != true` is what makes pull-to-refresh work. Without it a refresh
    // of an already-loaded list satisfied this guard and re-emitted the cached
    // page, so the gesture spun and changed nothing until the TTL lapsed.
    //
    // Deliberately not conditioned on `goods.isNotEmpty`: a genuinely empty
    // result is a result, and re-querying it on every visit to the page billed
    // a read to re-learn that the collection is still empty.
    if (wantsFirstPage && !filterChanged && reset != true && _isFresh(key)) {
      _safeEmit(UserGoodsStates(goods: goods, completed: _completedFor(key)));
      return;
    }

    if (wantsFirstPage) {
      goods = [];
      _goodsSeen.clear();
    }
    _goodsKey = key;

    await _runGuarded('goods', () async {
      try {
        final QueryPage page = await usersFirestore.paginateAllGoods(
          wasLargeEquipment: equipmentFilter,
          location: wantedCity,
          postedAfter: wantedSince.cutoff,
          reset: wantsFirstPage,
        );

        goods.addAll(page.wellFormed
            .map((PageRow row) => GoodModel.fromJson(row.data))
            .where((GoodModel good) =>
                !BlockedUsers.instance.contains(good.phone) &&
                _goodsSeen.admit(good)));
        _markLoaded(key, completed: page.exhausted);
        _safeEmit(UserGoodsStates(goods: goods, completed: page.exhausted));
      } catch (e, s) {
        _logError('paginateAllGoods', e, s);
        // Do not cache a failure: the next attempt must hit the network again.
        _loadedAt.remove(key);
        _safeEmit(UserGoodsStates(
            goods: goods, completed: true, error: _describeError(e)));
      }
    });
  }

  void emitWorkerGoodsStates() {
    _safeEmit(UserGoodsStates(goods: goods, completed: _completedFor(_goodsKey ?? '')));
  }

  void emitWorkersByRatingStates() {
    _safeEmit(WorkersByRatingStates(
        workersByRating: workersByRating, completed: _completedFor(_ratingsKey)));
  }

  /// Re-emits the requests already in memory, without touching Firestore.
  ///
  /// The projects page needs a [CustomersAskedServices] on the wire before it
  /// can render anything, and the last state emitted is usually some other
  /// screen's. Calling `paginateAllAskedServices` just to get one would fetch
  /// the *next* page — a billed read per visit — because the first-page guard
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

  /// Drops every blocked author's content out of the lists already in memory.
  ///
  /// The pagination methods filter as they map documents, which covers anything
  /// fetched *after* a block. It does not cover the far more likely case: the
  /// user blocks someone from a card they are looking at right now, goes back,
  /// and finds that person still sitting in the feed they came from — because
  /// that list was loaded before the block and is cached until the next reset.
  ///
  /// Re-emits all four feeds so whichever one is on screen rebuilds. Emitting
  /// to pages that are not mounted costs nothing.
  ///
  /// Not where the server holds the block list: no row there carries a phone
  /// to match, and the lists are read again instead ([_onServerListChanged]) —
  /// a re-emit would draw a list being read again as an empty one.
  void purgeBlockedFromLoadedLists() {
    if (BlockedUsers.instance.serverHoldsTheList) return;
    bool contains(String? phone) => BlockedUsers.instance.contains(phone);

    workers.removeWhere((UserModel w) => contains(w.phone));
    workersByRating.removeWhere((UserModel w) => contains(w.phone));
    goods.removeWhere((GoodModel g) => contains(g.phone));
    askedServices.removeWhere((AskedService s) => contains(s.customerPhone));
    ideas.removeWhere((IdeaPhoto i) => contains(i.contractorPhone));

    _safeEmit(WorkersStates(workers, _completedFor(_workersKey ?? '')));
    _safeEmit(WorkersByRatingStates(
        workersByRating: workersByRating, completed: _completedFor(_ratingsKey)));
    _safeEmit(UserGoodsStates(goods: goods, completed: _completedFor(_goodsKey ?? '')));
    emitAskedServicesStates();
    emitIdeasStates();
  }

  /// Where the server holds the block list ([BlockedUsers.serverListChanged]),
  /// the directory and the top-rated row (C1), the projects board (D1) and the
  /// gallery (C7) leave out the people the caller blocked, so a list held
  /// before the list moved is read again: its first page, with its filters as
  /// they stand once any read of it still out (which may have been answered
  /// before the move) has answered. Held is any of: read — with rows or with
  /// none, since a list whose every row was somebody blocked must come back
  /// when one is unblocked (the phone lane's reviewer, P22d-1); still showing
  /// rows though its last read failed, which drops the read mark (P22d-6); or
  /// being read. A list not loaded is read when it is opened. Goods are not
  /// among them: that build still reads them from Firestore.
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
    // See [paginateAllGoods] for why the sentinel is normalised here and not at
    // the call site.
    final String? wantedCity = AllCities.placeOrNull(location);
    final String key = 'workers|$service|$wantedCity';

    await _awaitInFlight('workers');

    final bool filterChanged = _workersKey != null && _workersKey != key;
    final bool wantsFirstPage =
        reset == true || filterChanged || workers.isEmpty;

    // See [paginateAllGoods] for why `reset != true` and the absent
    // `isNotEmpty` check both matter.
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

        workers.addAll(page.wellFormed
            .map((PageRow row) => UserModel.fromJson(row.data))
            .where((UserModel worker) =>
                !BlockedUsers.instance.contains(worker.phone)));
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

    // See [paginateAllGoods]. This one is called as
    // `paginateAllWorkersByRatings(true)` by the home pull-to-refresh, so
    // without `reset != true` the top-rated carousel never refreshed at all.
    if (wantsFirstPage && reset != true && _isFresh(key)) {
      _safeEmit(WorkersByRatingStates(
          workersByRating: workersByRating, completed: _completedFor(key)));
      return;
    }

    if (wantsFirstPage) workersByRating = [];

    await _runGuarded(key, () async {
      try {
        final QueryPage page = await _reads.paginateAllWorkers(
            byRating: true, reset: wantsFirstPage);

        workersByRating.addAll(page.wellFormed
            .map((PageRow row) => UserModel.fromJson(row.data))
            .where((UserModel worker) =>
                !BlockedUsers.instance.contains(worker.phone)));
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

  // ===========================================================================
  // معرض الأفكار — the inspiration gallery.
  //
  // Every contractor on this platform can publish photographs of finished work
  // ("أعمالي و مشاريعي السابقة"), and until this feed existed those photos were
  // reachable only by opening that one contractor's profile. A customer who
  // does not yet know which contractor they want — which is every customer at
  // the start — never saw a single one of them.
  //
  // On the Firestore build this walks contractor documents and flattens their
  // `projects` arrays into one photo feed. It is the cheapest list in the app
  // per item shown: one billed document yields as many tiles as that
  // contractor has published work. On the API build it pages C7, a photograph
  // a row. Which, and where the two differ, is [IdeasReads]'s.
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
    // [paginateAllGoods] for why `!reset` has to be part of this.
    if (wantsFirstPage && !filterChanged && !reset && _isFresh(key)) {
      _safeEmit(IdeasStates(ideas, _completedFor(key),
          trade: wantedTrade, city: wantedCity));
      return;
    }

    // A new filter reuses the same underlying query, so the list and the
    // Firestore cursor have to be dropped together.
    if (wantsFirstPage) ideas = <IdeaPhoto>[];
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
            ideas.map((IdeaPhoto photo) => photo.id).toSet();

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
        final int shortfall = minPhotos - (wantsFirstPage ? 0 : ideas.length);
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
            if (BlockedUsers.instance.contains(photo.contractorPhone)) continue;
            if (!seen.add(photo.id)) continue;
            ideas.add(photo);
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
        _safeEmit(IdeasStates(ideas, completed,
            trade: wantedTrade, city: wantedCity));
      } catch (e, s) {
        _logError('paginateIdeas', e, s);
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
  /// The open/closed filter runs client-side (see
  /// [UsersFirestore.paginateAskedServices]), so a page can come back full and
  /// still contribute nothing to the list. Without this loop the list would be
  /// empty *and* unscrollable, leaving no way to reach the next page; without
  /// the bound, a long run of non-matching documents would burn reads
  /// unattended.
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

  Future paginateAllAskedServices({
    AskedServiceFilter? filter,
    List<String>? trades,
    PostedSince? since,
    bool reset = false,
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
    // Firestore cursor have to be dropped together — paging on with a stale
    // cursor would skip straight past the newest matching requests.
    if (wantsFirstPage) askedServices = [];
    askedServicesFilter = wanted;
    askedServicesTrades = wantedTrades;
    askedServicesSince = wantedSince;

    await _runGuarded(_askedServicesKey, () async {
      try {
        bool completed = false;
        bool isFirstRound = wantsFirstPage;
        int added = 0;

        for (int round = 0;
            round < _askedServicesMaxRoundsPerCall && added < minRowsPerFetch;
            round++) {
          // The trades go to the store: the API narrows on the server, Firestore
          // ignores them and the filter below narrows by label (`RequestsReads`).
          final QueryPage page = await _board.fetchBoard(
              reset: isFirstRound,
              filter: wanted,
              postedAfter: wantedSince.cutoff,
              trades: wantedTrades);
          isFirstRound = false;

          // Counted after filtering, not before: the loop keeps fetching until
          // [minRowsPerFetch] rows survive it, so a page that held nothing but
          // blocked customers has to read as "found nothing" and pull the next
          // one.
          final List<AskedService> visible = page.wellFormed
              .map((PageRow row) => AskedService.fromJson(row.data))
              .where((AskedService service) =>
                  !BlockedUsers.instance.contains(service.customerPhone) &&
                  // Uncategorised requests match everyone — see
                  // [AskedService.matchesServices]. The round loop below keeps
                  // pulling while nothing survives this, so narrowing the feed
                  // to one trade cannot leave the contractor staring at an
                  // empty list while matching requests sit on the next page.
                  (wantedTrades.isEmpty ||
                      service.matchesServices(wantedTrades)))
              .toList();

          askedServices.addAll(visible);
          added += visible.length;

          // Checked after the rows are taken, so the last page's contents are
          // never dropped on the way out.
          if (page.exhausted) {
            completed = true;
            break;
          }
        }

        _markLoaded(key, completed: completed);
        _safeEmit(CustomersAskedServices(askedServices, completed, filter: wanted));
      } catch (e, s) {
        _logError('paginateAllAskedServices', e, s);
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
  // [UsersFirestore.pageSize] newer ones from other people.
  // ===========================================================================

  List<AskedService> myAskedServices = [];

  /// Which slice of [myAskedServices] is loaded. Defaults to الكل: a customer
  /// looking at their own posts wants all of them, open and closed.
  AskedServiceFilter myAskedServicesFilter = AskedServiceFilter.all;

  /// «طلباتي»'s first read came back full from D9, which takes a limit and no cursor (the page's
  /// `truncated`): its footer draws no «لا توجد طلبات أخرى», since requests may exist past it.
  bool myAskedServicesTruncated = false;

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
          myAskedServicesTruncated = page.truncated;
          isFirstRound = false;

          myAskedServices.addAll(
              page.wellFormed.map((PageRow row) => AskedService.fromJson(row.data)));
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
  /// The in-memory model is mutated **only after** Firestore acknowledges the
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
      // Through the seam (H4h-3): D5 on the API, the document on Firestore.
      await _requests.setOpen(askedService, isOpen: isOpen);

      askedService.isOpen = isOpen;
      // The lists may hold a different instance deserialized from the same
      // document (the detail page is handed one object, the list another), and
      // "طلباتي" holds its own copies of the same requests.
      for (final AskedService loaded in <AskedService>[
        ...askedServices,
        ...myAskedServices,
      ]) {
        if (loaded.customerPhone == askedService.customerPhone &&
            loaded.date == askedService.date) {
          loaded.isOpen = isOpen;
        }
      }

      _safeEmit(CustomersAskedServices(askedServices, _completedFor(key),
          filter: askedServicesFilter));
      _emitMyAskedServices();

      // Closing is the one that matters — a contractor whose offer is still
      // outstanding is otherwise left waiting on a request that has already
      // been filled — but reopening is announced too, because it is the moment
      // an offer they wrote off becomes live again. On the API the door tells
      // them (0264), in the flip's own transaction; the phone tells them only
      // on Firestore — never both.
      if (!_requests.applicantsAreTold) {
        await _notifyApplicants(
          customerPhone: askedService.customerPhone,
          serviceDate: askedService.date,
          event: NotificationEvents.requestOpenChanged(
            customerName: askedService.customerName,
            isOpen: isOpen,
            customerPhone: askedService.customerPhone,
            serviceDate: askedService.date,
          ),
        );
      }
      return true;
    } catch (e, s) {
      _logError('setAskedServiceOpenFromCubit', e, s);
      lastRequestFailure = _failureToken(e);
      _safeEmit(CustomersAskedServices(askedServices, _completedFor(key),
          filter: askedServicesFilter, statusError: _describeError(e)));
      return false;
    }
  }

  /// Asks one named contractor to quote on one of this customer's projects.
  ///
  /// On an API build the store's invitation is the whole of it (W-8i2): the
  /// server keeps it — once per customer, contractor and project, ever, from
  /// any device — and writes the contractor's notice in its own copy. On
  /// Firestore it is one notification written from the phone, with no new
  /// collection, no rules and no deletion cascade.
  ///
  /// On both, a note on this device ([hasInvited]) is the first check, exactly
  /// like [registerAskedServiceView]'s: without it the button is a "poke" — a
  /// customer who taps it three times sends three pushes, and the contractor
  /// learns to ignore the one notification that means somebody actually chose
  /// them. The note is written once the store took the invitation — or said it
  /// stood already — so a failed send can be retried.
  ///
  /// Returns `false` when this contractor has already been invited to this
  /// project, so the caller can say so rather than reporting a send that did
  /// not happen. A store's refusal is thrown, for the caller to word; a project
  /// or a contractor the build's store cannot address is a [StateError].
  Future<bool> inviteContractorToBid({
    required AskedService askedService,
    required UserModel contractor,
  }) async {
    final String? key = _invitedKey(askedService, contractor);
    if (key == null) throw StateError('this build cannot address the project or the contractor');
    if (contractor.phone.isNotEmpty && contractor.phone == askedService.customerPhone) return false;

    final SharedPreferences prefs = await SharedPreferences.getInstance();
    if (prefs.getBool(key) == true) return false;

    if (_requests.invitesThemselves) {
      final bool invited = await _requests.invite(askedService, contractor);
      // Invited now or before — from this device or another — the pair stands.
      await prefs.setBool(key, true);
      return invited;
    }

    await _notifications.createEvent(
      recipientPhone: contractor.phone,
      event: NotificationEvents.invitedToBid(
        customerName: askedService.customerName,
        customerPhone: askedService.customerPhone,
        serviceDate: askedService.date,
        projectSummary: askedService.serviceDetails,
        location: askedService.location,
      ),
    );

    // Flagged only after the write landed, so a failed send can be retried.
    await prefs.setBool(key, true);
    return true;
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
  /// [project], by the addresses the build's store invites by: the project's
  /// date and the contractor's phone on Firestore — the key every earlier
  /// build wrote, so its notes still hold — and the two accounts' ids on the
  /// API. Null when the store cannot address either.
  String? _invitedKey(AskedService project, UserModel contractor) {
    final bool byAccount = _requests.invitesThemselves;
    final String at = byAccount ? project.apiId : project.date;
    final String to = byAccount ? contractor.apiId : contractor.phone;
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
    QuoteMaterials materials = QuoteMaterials.unspecified,
    int validDays = 0,
    num costLabour = 0,
    num costMaterials = 0,
    num costEquipment = 0,
    num costOther = 0,
    QuoteVat vat = QuoteVat.unspecified,
    num vatRate = 0,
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

    // The check above only knows what this client cached — the feeds hold a
    // card for up to five minutes, so "open" here can be a project whose
    // customer hired somebody two minutes ago. One document read against the
    // live truth is what keeps a losing offer (and its "عرض جديد" push to a
    // customer who has already decided) from being filed at all. A read
    // failure falls through: the write's own failure handling covers it, and
    // refusing to bid because a pre-check timed out would be worse.
    //
    // A FIRESTORE ROW'S (H5-1b-3). A row the API answered has no document to read here — its
    // customer's phone is not sent — and D13 asks the live question itself, in the save, refusing
    // a project that is no longer open by name (409 `not_open`).
    if (askedService.apiId.isEmpty) {
      try {
        final AskedService? live = await usersFirestore.fetchAskedService(
          customerPhone: askedService.customerPhone,
          serviceDate: askedService.date,
        );
        if (live == null) {
          throw StateError('لم يعد هذا المشروع متاحًا');
        }
        if (!live.isOpen) {
          // Sync the stale card while we know the truth.
          askedService.status = live.status;
          throw StateError('لم يعد هذا الطلب يستقبل عروضًا');
        }
      } on StateError {
        rethrow;
      } catch (_) {
        // Pre-check unavailable (offline blip): proceed on the cached state.
      }
    }

    // Clamped here as well as in the form and in `firestore.rules`. This is the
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
      materials: materials,
      validDays: validDays <= 0
          ? 0
          : (validDays > kMaxQuoteDurationDays
              ? kMaxQuoteDurationDays
              : validDays),
      // Copied onto the offer so "عروضي" can render it without reading the
      // parent request back. Excerpted, because the full details can run to
      // 4000 characters and this is one line on a card.
      projectSummary: _excerpt(askedService.serviceDetails),
      projectLocation: askedService.location,
      customerName: askedService.customerName,
      // Clamped here too, for the same reason the price is: this is the last
      // place these are ordinary Dart before they become a document other
      // people make decisions against.
      costLabour: _safeMoney(costLabour),
      costMaterials: _safeMoney(costMaterials),
      costEquipment: _safeMoney(costEquipment),
      costOther: _safeMoney(costOther),
      vat: vat,
      vatRate: vatRate <= 0 ? 0 : (vatRate > kMaxVatRate ? kMaxVatRate : vatRate),
      // The milestones too, where every other term is clamped (rev, H5-1b-3a): each through
      // `ProposedStage.fromJson`, the one clamp for every field of a stage, and no more than the
      // twelve the API takes. Unclamped, one typed past D13's bounds lost the whole save to a 400.
      proposedStages: <ProposedStage>[
        for (final ProposedStage stage in proposedStages.take(kMaxProposedStages))
          ProposedStage.fromJson(stage.toJson()),
      ],
    );

    final bool isNew;
    try {
      isNew = await _quotes.fileQuote(askedService, application);
    } on ApiException catch (e) {
      // The API's refusal by name, said as the cubit's own refusals are said: a StateError whose
      // message the sheet shows as it is («لم يعد هذا الطلب يستقبل عروضًا», «هذه الخدمة للمقاولين
      // فقط») — never dressed up as a retryable failure.
      throw StateError(apiMessage(e));
    }

    if (isNew) {
      askedService.applicationsCount++;
      // The same project elsewhere in the feed — by its address on the API, where no row carries
      // a customer's phone, and by phone and date on Firestore.
      bool same(AskedService loaded) => askedService.apiId.isNotEmpty
          ? loaded.apiId == askedService.apiId
          : loaded.customerPhone == askedService.customerPhone && loaded.date == askedService.date;
      for (final AskedService loaded in askedServices) {
        if (same(loaded) && !identical(loaded, askedService)) {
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
    if (isNew && !_quotes.timesTheResponse) {
      unawaited(_recordResponseTime(askedService: askedService, me: me));
    }
    if (isNew && !_quotes.tellsTheCustomer) {
      await _notify(
        recipient: askedService.customerPhone,
        event: NotificationEvents.applicationFiled(
          contractorName: me.name,
          contractorPhone: me.phone,
          customerPhone: askedService.customerPhone,
          serviceDate: askedService.date,
          price: safePrice,
        ),
      );
    }
  }

  /// Folds the time this contractor took to answer [askedService] into their
  /// public "يرد عادةً خلال ..." average.
  ///
  /// Only on a *first* offer, so editing a quote a week later cannot rewrite
  /// how fast it was filed.
  ///
  /// Answers older than a fortnight are dropped rather than counted. A
  /// contractor scrolling back through the archive and quoting a two-month-old
  /// project is not being slow, and one such entry would drag an otherwise
  /// honest average past the point where the badge means anything. Fire and
  /// forget: a statistic must never be able to fail the offer it describes.
  Future<void> _recordResponseTime({
    required AskedService askedService,
    required UserModel me,
  }) async {
    try {
      final DateTime? published = DateTime.tryParse(askedService.date);
      if (published == null) return;

      final int minutes = DateTime.now().difference(published).inMinutes;
      if (minutes < 0 || minutes > 14 * 24 * 60) return;

      await usersFirestore.recordQuoteResponseTime(
        contractorPhone: me.phone,
        minutes: minutes,
      );

      // Mirrored onto the model in hand so the contractor's own profile shows
      // the new average without a re-read.
      me.quoteResponses++;
      me.quoteResponseMinutes += minutes;
    } catch (e, s) {
      _logError('_recordResponseTime', e, s);
    }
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

  static const String _myOffersKey = 'myOffers';

  /// The pipeline figures for whatever is currently loaded.
  OffersSummary get myOffersSummary => OffersSummary.of(myOffers);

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

    // An offer the API answered (D19, H5-1b-3) has no path at all: it carries its project's
    // address instead, which is what D2 opens it by and D14 withdraws by. Only such a row, with no
    // ancestors — the depth rule below still decides every Firestore row.
    final Object? apiId = row.data['projectApiId'];
    if (row.ancestors.isEmpty && apiId is String && apiId.isNotEmpty) {
      final Object? filed = row.data['date'];
      return MyOffer(
        application: ServiceApplication.fromJson(row.data),
        customerPhone: '',
        serviceDate: filed is String ? filed : '',
        projectApiId: apiId,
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
    bool reset = false,
  }) async {
    final OfferFilter wanted = filter ?? myOffersFilter;
    final String key = '$_myOffersKey|${wanted.name}';

    await _awaitInFlight(_myOffersKey);

    final bool filterChanged = wanted != myOffersFilter;
    final bool wantsFirstPage = reset || filterChanged || myOffers.isEmpty;

    if (wantsFirstPage && !filterChanged && !reset && _isFresh(key)) {
      myOffersFilter = wanted;
      _safeEmit(MyOffers(myOffers, _completedFor(key), filter: wanted));
      return;
    }

    if (wantsFirstPage) myOffers = <MyOffer>[];
    myOffersFilter = wanted;

    final String me = phone;
    if (me.isEmpty) {
      // A guest has no offers, and asking for them would throw in the data
      // layer. Terminal, so the footer settles instead of spinning.
      _markLoaded(key, completed: true);
      _safeEmit(MyOffers(myOffers, true, filter: wanted));
      return;
    }

    await _runGuarded(_myOffersKey, () async {
      try {
        bool completed = false;
        bool isFirstRound = wantsFirstPage;
        int added = 0;

        // Same round loop as the request feed: the status filter runs on the
        // client, so a whole page can contribute nothing and the caller must
        // not read that as the end of the list.
        for (int round = 0;
            round < _askedServicesMaxRoundsPerCall && added < minRowsPerFetch;
            round++) {
          // Through the seam (H5-1b-3): the API narrows to [wanted] itself and the filter below
          // is then a no-op; Firestore answers every offer and the filter below narrows.
          final QueryPage page = await _quotes.fetchMyOffers(
            contractorPhone: me,
            reset: isFirstRound,
            filter: wanted,
          );
          isFirstRound = false;

          final List<MyOffer> visible = <MyOffer>[];
          for (final PageRow row in page.wellFormed) {
            final MyOffer? offer = offerFrom(row);
            if (offer == null) continue;
            // An offer on a project posted by somebody this contractor has blocked stays hidden
            // — ON FIRESTORE, where the offer carries the customer's phone. On the API it carries
            // none (and `block` refuses '', so this never matches there), and D19 lists the
            // caller's own offers whoever posted the project: `ContractorQuotes`' declared
            // divergence — the contractor's own record, nothing disclosed (rev, H5-1b-3b).
            if (BlockedUsers.instance.contains(offer.customerPhone)) continue;
            if (!wanted.matches(offer.application)) continue;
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
        _safeEmit(MyOffers(myOffers, completed, filter: wanted));
      } catch (e, s) {
        _logError('paginateMyOffers', e, s);
        _loadedAt.remove(key);
        _safeEmit(MyOffers(myOffers, true,
            error: _describeError(e), filter: wanted));
      }
    });
  }

  /// The project one of this contractor's offers was filed on. One read.
  ///
  /// `null` when the customer has since deleted it, which the caller reports as
  /// "لم يعد هذا المشروع متاحا" rather than as a failure.
  Future<AskedService?> loadOfferProject(MyOffer offer) {
    // An offer the API answered opens its project by the address, through the board's reads — D2,
    // which shows a project on the board or off it (0317), and off it gives its free-text answers
    // to its parties alone: this contractor, who quoted, is one (the owner, 4 October 2026). A
    // Firestore offer by its path, as before.
    if (offer.projectApiId.isNotEmpty) return _board.fetchOne(offer.projectApiId);
    return usersFirestore.fetchAskedService(
      customerPhone: offer.customerPhone,
      serviceDate: offer.serviceDate,
    );
  }

  /// Takes the signed-in contractor's offer off the table.
  ///
  /// A status change, never a delete: deleting would make the offer disappear
  /// from under a customer who was midway through comparing it, and
  /// `applicationsCount` may only ever step forward under `firestore.rules`,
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

    try {
      await _quotes.withdrawOffer(offer);
    } on ApiException catch (e) {
      // The API's refusal by name — a quote the customer has decided on, or one withdrawn too often
      // inside the hour (0307) — as the page shows the cubit's own refusals: a StateError's message.
      throw StateError(apiMessage(e));
    }

    // Mutated only after the server write landed.
    application.status = ServiceApplicationStatus.withdrawn;
    _safeEmit(MyOffers(myOffers, _completedFor('$_myOffersKey|${myOffersFilter.name}'),
        filter: myOffersFilter));

    // The customer may have been about to accept this price. Best-effort, and
    // never allowed to report the withdrawal itself as failed. Only where the store does not tell
    // them itself — the API writes the notice inside the withdrawal (0307).
    if (!_quotes.tellsTheCustomer) {
      await _notify(
        recipient: offer.customerPhone,
        event: NotificationEvents.offerWithdrawn(
          contractorName: application.contractorName,
          contractorPhone: application.contractorPhone,
          customerPhone: offer.customerPhone,
          serviceDate: offer.serviceDate,
        ),
      );
    }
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
    // such row, and the Firestore write would land on no document at all.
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
  /// on the board, and always on Firestore, whose rows arrive whole.
  Future<AskedService?> loadBoardProject(String apiId) => _board.fetchOne(apiId);

  /// Every quote on the customer's own [askedService], through the seam (H5-1b-3): D11 on the API,
  /// the project's subcollection on Firestore.
  Future<List<ServiceApplication>> loadAskedServiceApplications(
          AskedService askedService) =>
      _customerQuotes.fetchQuotesOn(askedService);

  /// The signed-in contractor's own application on [askedService], or `null`.
  Future<ServiceApplication?> loadMyApplication(
      AskedService askedService) async {
    if (phone.isEmpty) return null;
    return _quotes.fetchMyQuote(askedService, contractorPhone: phone);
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

    try {
      // Through the seam (H5-1d): D17 on the API, the document on Firestore.
      await _negotiation.setVisit(askedService, application,
          status: status, visitAt: visitAt, proposedBy: proposedBy);
    } on ApiException catch (e) {
      // The API's refusal by name — the moment not ahead, nothing proposed to answer, one's own
      // proposal, a quote no longer live — reaches the page as its sentence.
      throw StateError(apiMessage(e));
    }

    // Only after the write lands.
    application.visitAt = visitAt;
    application.visitStatus = status;
    application.visitProposedBy = proposedBy;
    // A quote the API answered says whose proposal it is relative to the reader: a proposal just
    // made is the viewer's own. A Firestore quote leaves it null and keeps the phone above.
    if (application.visitProposedByMe != null && status == SiteVisitStatus.proposed) {
      application.visitProposedByMe = true;
    }

    // On the API the visit's door told the other party in its own transaction (0262).
    if (_negotiation.tellsTheOtherParty) return;

    // The other party to this offer, whichever side we are.
    final String recipient = me == askedService.customerPhone
        ? application.contractorPhone
        : askedService.customerPhone;
    if (recipient.isEmpty || recipient == me) return;

    NotificationEvent? event;
    switch (status) {
      case SiteVisitStatus.proposed:
        event = NotificationEvents.siteVisitProposed(
          proposerName: actorName,
          proposerPhone: me,
          customerPhone: askedService.customerPhone,
          serviceDate: askedService.date,
          whenLabel: whenLabel,
        );
        break;
      case SiteVisitStatus.confirmed:
        event = NotificationEvents.siteVisitConfirmed(
          confirmerName: actorName,
          confirmerPhone: me,
          customerPhone: askedService.customerPhone,
          serviceDate: askedService.date,
          whenLabel: whenLabel,
        );
        break;
      case SiteVisitStatus.declined:
        event = NotificationEvents.siteVisitDeclined(
          declinerName: actorName,
          declinerPhone: me,
          customerPhone: askedService.customerPhone,
          serviceDate: askedService.date,
        );
        break;
      case SiteVisitStatus.none:
        // Clearing a visit is a correction, not news. Same rule as moving an
        // application back to pending below.
        break;
    }
    if (event == null) return;

    // Fire and forget, and [_notify] swallows its own failures: the visit is
    // already arranged on the server, and a push that does not go out must not
    // report the arrangement itself as failed.
    unawaited(_notify(recipient: recipient, event: event));
  }

  // The hire index is NOT written from here, and must not be.
  //
  // `users/{customer}/hires/{contractor}` is what the `reviews` rule reads to
  // decide whether a review may exist at all, so `firestore.rules` makes it
  // `allow write: if false` to every client — a customer owns that subtree, and
  // a client-written hire is a customer forging unlimited entitlements to
  // review anyone by inventing project dates.
  //
  // `onApplicationApproved` writes it instead, from the approval itself, which
  // is a fact the customer cannot author; it also removes the project again
  // when an acceptance is withdrawn. Approvals predating that trigger are
  // repaired by phase 1 of `backend/tools/migrate_reviews.js`, which runs on the Admin
  // SDK and is the only thing that can write this collection.
  //
  // A `_recordHire` and a `_backfillHires` used to live here and call
  // `usersFirestore.recordHire`. Both were guaranteed `permission-denied` under
  // the deployed rules and both swallowed the failure, so the backfill could
  // never do the repair its own comment promised — it just cost one refused
  // round-trip per approved offer every time a customer opened their project.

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
      if (loaded.customerPhone == askedService.customerPhone &&
          loaded.date == askedService.date) {
        loaded.status = askedService.status;
        loaded.completedAt = askedService.completedAt;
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
  /// Through the seam (H5-1b-3): D16 on the API, whose door makes the whole decision in one
  /// transaction and tells the winner and every loser itself (0259); the batch on Firestore, where
  /// the phone tells them. The rivals are found by [ServiceApplication.isSameQuoteAs] — a quote from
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

    try {
      await _customerQuotes.approve(askedService, application, losers: losers);
    } on ApiException catch (e) {
      throw StateError(apiMessage(e));
    }

    // Mutated only after the decision landed, exactly as it was made.
    application.status = ServiceApplicationStatus.approved;
    for (final ServiceApplication other in losers) {
      other.status = ServiceApplicationStatus.rejected;
    }
    askedService.status = AskedServiceStatus.inProgress;
    _mirrorAskedServiceStatus(askedService);

    // On the API the door has told the winner and every loser already, in the decision's own
    // transaction; telling them here as well would tell each of them twice.
    if (_customerQuotes.tellsTheApplicants) return;

    await _notify(
      recipient: application.contractorPhone,
      event: NotificationEvents.applicationApproved(
        customerName: askedService.customerName,
        customerPhone: askedService.customerPhone,
        serviceDate: askedService.date,
      ),
    );
    if (losers.isEmpty) return;
    try {
      await _notifications.createEventForMany(
        recipients: losers
            .map((ServiceApplication other) => other.contractorPhone),
        event: NotificationEvents.applicationRejected(
          customerName: askedService.customerName,
          customerPhone: askedService.customerPhone,
          serviceDate: askedService.date,
        ),
        excludePhone: phone,
      );
    } catch (e, s) {
      // The hire is already made; failing to break bad news must not report
      // the acceptance itself as failed.
      _logError('approveApplicationFromCubit', e, s);
    }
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
      // Through the seam (H4h-3): D6 on the API, the document on Firestore.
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

    // On the API the completion's door credited the job (0256) and told the
    // hire (0300) in its own transaction; the phone does both only on
    // Firestore. Doing them here as well would credit twice and tell twice.
    if (_requests.applicantsAreTold) return true;

    try {
      // The same stable id the payment plan's completion path writes, so a
      // project finished through both doors still counts exactly once.
      await usersFirestore.recordCompletedJob(
        contractorPhone: approved.contractorPhone,
        jobId: '${askedService.customerPhone}|${askedService.date}',
        title: _excerpt(askedService.serviceDetails, max: 60),
      );
    } catch (e, s) {
      _logError('completeAskedServiceFromCubit.recordCompletedJob', e, s);
    }

    await _notify(
      recipient: approved.contractorPhone,
      event: NotificationEvents.projectCompleted(
        customerName: askedService.customerName,
        customerPhone: askedService.customerPhone,
        serviceDate: askedService.date,
      ),
    );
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
    await usersFirestore.updateName(
        name: name, phone: phone, wasCustomer: currentUserModel!.wasCustomer);
    currentUserModel!.name = name;
    // `context.mounted`, not a `mounted` field: this is a cubit, so there is no
    // State lifecycle to check. The context belongs to whichever screen called
    // in, and that screen can be popped while the Firestore write is in flight
    // — showing a toast through a defunct element throws. The state emit below
    // is the part that must always happen; the toast is courtesy.
    if (context.mounted) showDoneToast('تم تعديل الأسم', context);
    _safeEmit(UserDataStates(
      userModel: currentUserModel!,
    ));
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
  Future updateLocationFromCubit(
      {required String location,
      required String phone,
      required BuildContext context}) async {
    if (!AllCities.isPlace(location)) return;
    await usersFirestore.updateLocation(location: location, phone: phone);
    currentUserModel!.location = location.trim();
    // See [updateNameFromCubit] for why this is `context.mounted`.
    if (context.mounted) showDoneToast('تم تعديل المدينة', context);
    _safeEmit(UserDataStates(
      userModel: currentUserModel!,
    ));
  }

  Future updateProfileImageUrl() async {
    String? url;
    File? file;
    ImagePicker picker = ImagePicker();
    XFile? xFile = await picker.pickImage(source: ImageSource.gallery);
    if (xFile != null) {
      String imageName = basename(xFile.path);
      file = File(xFile.path);
      url = await storage.uploadImage(file, imageName);
      await usersFirestore.updateImageUrl(
          url: url,
          phone: _currentPhone,
          wasCustomer: currentUserModel!.wasCustomer);
      currentUserModel!.imageUrl = url;
    }

    _safeEmit(UserDataStates(
      userModel: currentUserModel!,
    ));
  }

  Future addNewService({required String service, required context}) async {
    await usersFirestore.addNewService(service: service, phone: _currentPhone);
    currentUserModel!.services.add(service);

    _safeEmit(UserDataStates(
      userModel: currentUserModel!,
    ));
    showToast('تم إضافه خدمه جديده',
        position: StyledToastPosition.top,
        duration: const Duration(seconds: 2),
        backgroundColor: Colors.green,
        textAlign: TextAlign.end,
        context: context);
  }

  Future<UserModel> getEachWorkerDataFromCubit(String phone) async {
    return await usersFirestore.getEachWorkerData(phone);
  }

  /// The profile page's own read (54c), by whichever address the model
  /// carries; null for an account that is not there. Whichever store this
  /// build reads.
  Future<UserModel?> loadProfile(String address) => _reads.fetchProfile(address);

  /// The profile page's reviews (54c), whichever store this build reads.
  Future<ReviewsPage> loadReviewsPage(String address, {PageCursor? startAfter}) =>
      _reads.fetchReviews(address, startAfter: startAfter);

  Future addNewGoodFromCubit2(GoodModel goodModel, context) async {
    await usersFirestore.addNewGood2(goodModel: goodModel, phone: _currentPhone);
    goods.add(goodModel);
    goods.sort(
      (a, b) => b.date.compareTo(a.date),
    );
    if (context.mounted) showDoneToast('تم إضافة منتج جديد', context);
    _safeEmit(UserGoodsStates(goods: goods, completed: _completedFor(_goodsKey ?? '')));
  }

  Future removeUserService(String service) async {
    await usersFirestore.removeService(_currentPhone, service);
  }

  Future<String> uploadImage(File file, String name) async {
    return await storage.uploadImage(file, name);
  }

  /// A photo anyone may see — a listing's, a property's, an announcement's, a
  /// request's — to whichever store this build writes (H4c-2): the address, and
  /// on the API the upload id the write routes take.
  Future<PickedPhoto> uploadPublicPhoto(File file) => _uploads.uploadPublicImage(file);

  /// A milestone's photograph goes where the plan goes (E-3b): on an API build a
  /// PRIVATE upload (`stage_evidence`), served only to the schedule's two
  /// parties through a signed read — an upload id and no address, the picker
  /// drawing the local file; on a Firebase build what it has always been.
  ///
  /// ON FIREBASE THAT EVIDENCE IS STILL WORLD-READABLE, as it was before this
  /// seam existed: `Storage.uploadImage` writes `images/{objectId}`, and
  /// `storage.rules` allows every read of `images/`. "Only the two parties" is
  /// the Postgres design, which the API build now uses; the live Firebase path
  /// is left as it is (no live-app changes) — so the sentence that names its
  /// exposure stays (mokawlon-c8, H4c-2, from code).
  Future<PickedPhoto> uploadStagePhoto(File file) => _uploads.uploadEvidence(file);

  Future updateHourRateFormCubit(
      {required String rate, required BuildContext context}) async {
    await usersFirestore.updateUserHourRate(rate: rate, phone: _currentPhone);
    currentUserModel!.hourlyRate = rate;
    if (context.mounted) showDoneToast('تم تعديل سعر ساعه العمل', context);
    _safeEmit(UserDataStates(
      userModel: currentUserModel!,
    ));
  }

  Future updateUserAboutMe(String aboutMe, context) async {
    await usersFirestore.updateAboutMe(aboutMe);
    currentUserModel!.aboutMe = aboutMe;
    if (context.mounted) showDoneToast('تم إضافه نبذه', context);
    _safeEmit(UserDataStates(
      userModel: currentUserModel!,
    ));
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

  /// Whether the store that took the reply told the reviewer itself (F3 does).
  bool get replyTellsReviewer => _contractorReviews.replyTellsReviewer;

  /// One page of a contractor's reviews, newest first.
  Future<List<RateModel>> loadReviews(String subjectPhone) {
    return reviewsFirestore.fetchReviews(subjectPhone: subjectPhone);
  }

  // `rateContractorFromCubit` used to sit here: rate any contractor by phone,
  // no hire checked, no project named. Nothing called it — the payment plan
  // builds its own [RateModel] and injects it — so it was an unguarded way into
  // the ratings array kept alive by nothing but its doc comment. Deleted
  // alongside the gate it would have walked straight around.

  // ===========================================================================
  // "منتجاتي" — the seller's own listings.
  //
  // Sellers could add a listing and could delete one if they happened to scroll
  // past it in the public feed, but had no list of their own — the same gap
  // contractors had with their offers. Marking something sold was impossible
  // for the same reason.
  // ===========================================================================

  List<GoodModel> myGoods = <GoodModel>[];

  static const String _myGoodsKey = 'myGoods';

  Future<void> paginateMyGoods({bool reset = false}) async {
    final String me = phone;
    if (me.isEmpty) {
      _safeEmit(MyGoods(myGoods, true));
      return;
    }

    const String key = _myGoodsKey;
    await _awaitInFlight(key);

    final bool wantsFirstPage = reset || myGoods.isEmpty;
    if (wantsFirstPage && !reset && _isFresh(key)) {
      _safeEmit(MyGoods(myGoods, _completedFor(key)));
      return;
    }
    if (wantsFirstPage) myGoods = <GoodModel>[];

    await _runGuarded(key, () async {
      try {
        final QueryPage page = await usersFirestore.paginateMyGoods(
          ownerPhone: me,
          reset: wantsFirstPage,
        );
        myGoods.addAll(page.wellFormed
            .map((PageRow row) => GoodModel.fromJson(row.data))
            .toList());

        _markLoaded(key, completed: page.exhausted);
        _safeEmit(MyGoods(myGoods, page.exhausted));
      } catch (e, s) {
        _logError('paginateMyGoods', e, s);
        _loadedAt.remove(key);
        _safeEmit(MyGoods(myGoods, true, error: _describeError(e)));
      }
    });
  }

  /// Marks one of the signed-in seller's listings sold, or relists it.
  ///
  /// Mutates the local copies only after the write lands, and mirrors onto the
  /// public feed's copy too — otherwise the browse tab keeps showing an item as
  /// available until it refetches.
  Future<bool> setGoodAvailabilityFromCubit({
    required GoodModel good,
    required bool isAvailable,
  }) async {
    final String me = phone;
    if (me.isEmpty || good.phone != me) return false;
    if (good.isAvailable == isAvailable) return true;

    try {
      await usersFirestore.setGoodAvailability(
        ownerPhone: me,
        goodDate: good.date,
        isAvailable: isAvailable,
      );
    } catch (e, s) {
      _logError('setGoodAvailabilityFromCubit', e, s);
      return false;
    }

    good.isAvailable = isAvailable;
    for (final GoodModel loaded in <GoodModel>[...goods, ...myGoods]) {
      if (loaded.phone == good.phone && loaded.date == good.date) {
        loaded.isAvailable = isAvailable;
      }
    }
    _safeEmit(MyGoods(myGoods, _completedFor(_myGoodsKey)));
    emitWorkerGoodsStates();
    return true;
  }

  /// Submits the signed-in contractor's documents for verification.
  ///
  /// Returns the problem to show, or `null` on success. The number's shape is
  /// checked here so an obvious typo never costs a round trip — and again in
  /// the Cloud Function — or, on the API build, the database's own trigger
  /// (0110) — because a client-side check is a convenience, never a guarantee.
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

    final VerificationApi? api = _verification;
    if (api != null) return _askToBeVerified(api, me, document, documentNumber, documentPhoto);

    // Uploaded before the request is written, so the trigger never fires on a
    // document that is still uploading. A failed upload is reported rather than
    // silently filing a claim with no evidence behind it.
    String documentPath = '';
    if (documentPhoto != null) {
      try {
        documentPath = await storage.uploadVerificationDocument(
          file: documentPhoto,
          contractorPhone: me.phone,
        );
      } catch (e, s) {
        _logError('submitVerificationFromCubit upload', e, s);
        return 'تعذر رفع صورة الوثيقة، حاول مرة أخرى';
      }
    }

    try {
      await usersFirestore.submitVerification(VerificationRequest(
        contractorPhone: me.phone,
        contractorName: me.name,
        document: document,
        documentNumber: VerificationRules.normalise(documentNumber),
        submittedAt: DateTime.now().toString(),
        documentPath: documentPath,
      ));
    } catch (e, s) {
      _logError('submitVerificationFromCubit', e, s);
      return 'تعذر إرسال الطلب، حاول مرة أخرى';
    }

    // Mirrored locally so the card updates at once. The authoritative value is
    // whatever the trigger writes; this is only the optimistic half, and it is
    // never sent back to Firestore — `UserModel.toJson` omits it.
    me.verificationStatus = VerificationStatus.pending;
    me.verificationNote = 'تم استلام طلبك وهو قيد المراجعة';
    _safeEmit(UserDataStates(userModel: me));
    return null;
  }

  /// The API build's ask (V1): the photograph first, private, then P1 naming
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
      return apiMessage(e);
    }
    me.verificationStatus = answer.status;
    me.verificationNote = answer.note;
    _safeEmit(UserDataStates(userModel: me));
    return answer.status == VerificationStatus.rejected ? answer.note : null;
  }

  /// Marks the signed-in contractor as taking on work, or not.
  ///
  /// Mutates the local model only after the write lands, so a failed call
  /// cannot leave the profile showing a state the server never accepted.
  Future<bool> setAvailabilityFromCubit(bool isAvailable) async {
    final UserModel? me = currentUserModel;
    if (me == null || me.wasCustomer) return false;
    if (me.isAvailable == isAvailable) return true;

    try {
      await usersFirestore.setAvailability(
        contractorPhone: me.phone,
        isAvailable: isAvailable,
      );
    } catch (e, s) {
      _logError('setAvailabilityFromCubit', e, s);
      return false;
    }

    me.isAvailable = isAvailable;
    // Mirror onto any copy of this contractor already sitting in a loaded list,
    // so the directory does not keep showing the old badge until it refetches.
    for (final UserModel loaded in <UserModel>[...workers, ...workersByRating]) {
      if (loaded.phone == me.phone) loaded.isAvailable = isAvailable;
    }
    _safeEmit(UserDataStates(userModel: me));
    return true;
  }

  Future addNewProject({
    required String name,
    required String comment,
    required String date,
    required String imageUrl,
  }) async {
    ProjectModel projectModel = ProjectModel(
        name: name, date: date, imageUrl: imageUrl, comment: comment);
    await usersFirestore.addProject(projectModel);
    currentUserModel!.projects.add(projectModel.toJson());
    _safeEmit(UserDataStates(
      userModel: currentUserModel!,
    ));
  }

  /// Whether this customer already has an open project with the same text.
  ///
  /// A double-tap on "أنشر طلبك", or a customer who forgot they posted last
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
    // Through the seam (H4g-2): D3 on the API, which answers the project's
    // address and keeps it on the model for the edit that follows; Firestore
    // answers '' — its address is the phone and the date the model already has.
    askedService.apiId = await _requests.publish(askedService);
    // Telling matching contractors is a Cloud Function's job, and it now fires
    // on APPROVAL rather than on this write — see `onAskedServiceReviewed` in
    // `backend/functions/index.js`. Notifying on create would have sent every matching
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

  /// Returns `true` only when Firestore accepted the edit.
  ///
  /// Callers used to fire this and pop the dialog immediately, so the card
  /// showed the new text whether or not the write landed. There was also no
  /// try/catch anywhere on the chain, and the `firstWhere` below threw
  /// `StateError` whenever the edited request was not in the loaded page — an
  /// unhandled async error nobody ever saw.
  ///
  /// [images] follows the same nullable contract as the Firestore call it wraps:
  /// `null` leaves the stored photos untouched, a list — including an empty one
  /// — replaces them.
  Future<bool> editAskedSeriveDetails(
    askedServiceDate,
    newDeatils, {
    List<String>? images,
  }) async {
    final UserModel? me = currentUserModel;
    if (me == null) return false;
    lastRequestFailure = null;
    try {
      if (_requests.applicantsAreTold) {
        // THE API HAS ONE EDIT DOOR, and this dialog is its second front (rev,
        // H4g B1). D4 replaces the whole project, so the details cannot go
        // alone: read the project whole — its uploads and the fields no form
        // shows — change the details and nothing else, and save it through the
        // same seam the edit form uses. The door tells the applicants (0299).
        // A feed row this build read from Firestore has no API address and is
        // refused, never written to Firestore behind the API's back.
        //
        // The photographs change through the form, which carries their uploads;
        // an address list cannot become uploads here.
        if (images != null) throw const ApiException(0, 'photo_not_uploaded');
        AskedService? loaded;
        for (final AskedService s in <AskedService>[...myAskedServices, ...askedServices]) {
          if (s.date == askedServiceDate && s.customerPhone == me.phone) {
            loaded = s;
            break;
          }
        }
        final AskedService? whole = loaded == null || loaded.apiId.isEmpty
            ? null
            : await _mine.fetchMineDetail(phone: me.phone, id: loaded.apiId);
        if (whole == null) throw const ApiException(0, 'not_found');
        whole.serviceDetails = newDeatils;
        await _requests.updateContent(whole);
      } else {
        await usersFirestore.editAskedServiceDetails(
          me.phone,
          askedServiceDate,
          newDeatils,
          images: images,
        );
      }
      for (final AskedService s in <AskedService>[
        ...askedServices,
        ...myAskedServices,
      ]) {
        // Both fields, as every sibling loop in this file compares:
        // `askedServices` is the global feed, and a date alone is not a key
        // across customers.
        if (s.date == askedServiceDate && s.customerPhone == me.phone) {
          s.serviceDetails = newDeatils;
          // Reassigned through the same cap the constructor applies, so an
          // edit cannot put a longer list in front of the UI than a create
          // could.
          if (images != null) {
            s.images = <String>[...images.take(kMaxRequestImages)];
          }
        }
      }
      _safeEmit(CustomersAskedServices(askedServices, _completedFor(_currentAskedServicesKey),
          filter: askedServicesFilter));
      _emitMyAskedServices();

      // Addressed from the edit itself, not from the loaded list: a request
      // being edited from a screen that never paged it in is still a request
      // its applicants priced an offer against. On the API the edit's door
      // told them (0299); the phone tells them only on Firestore.
      if (!_requests.applicantsAreTold) {
        await _notifyApplicants(
          customerPhone: me.phone,
          serviceDate: askedServiceDate,
          event: NotificationEvents.requestEdited(
            customerName: me.name,
            customerPhone: me.phone,
            serviceDate: askedServiceDate,
          ),
        );
      }
      return true;
    } catch (e, s) {
      _logError('editAskedSeriveDetails', e, s);
      lastRequestFailure = _failureToken(e);
      return false;
    }
  }

  /// Files one round of a negotiation, from either side.
  ///
  /// The whole design rests on one rule: **a round never changes `status`.**
  /// That leaves the never-self-approve clause in `firestore.rules` exactly as
  /// written, leaves `onApplicationApproved` asleep, and keeps "the customer
  /// accepted" meaning the one thing it has always meant — the approval batch.
  /// A contractor "accepting" a counter is them re-filing their own offer at
  /// that number, still pending, with an `accepted` round attached.
  ///
  /// Returns the round that was filed, or null when the write failed.
  Future<QuoteRound?> fileQuoteRound({
    required AskedService askedService,
    required ServiceApplication application,
    required RoundKind kind,
    num price = 0,
    int durationDays = 0,
    String note = '',
  }) async {
    final UserModel? me = currentUserModel;
    if (me == null) return null;

    final bool amCustomer = me.phone == askedService.customerPhone;
    if (!amCustomer && me.phone != application.contractorPhone) return null;
    if (!application.canCounter) return null;

    final QuoteRound round = QuoteRound(
      by: amCustomer ? RoundBy.customer : RoundBy.contractor,
      kind: kind,
      price: _safeMoney(price),
      durationDays: durationDays <= 0
          ? 0
          : (durationDays > kMaxQuoteDurationDays
              ? kMaxQuoteDurationDays
              : durationDays),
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

    lastQuoteFailure = null;
    try {
      // Through the seam (H5-1d): D15 on the API, the document on Firestore.
      await _negotiation.fileRound(askedService, application, round, next);
    } on ApiException catch (e, s) {
      _logError('fileQuoteRound', e, s);
      lastQuoteFailure = apiMessage(e);
      return null;
    } catch (e, s) {
      _logError('fileQuoteRound', e, s);
      return null;
    }

    // On the API the round's door told the other party in its own transaction (0262).
    if (_negotiation.tellsTheOtherParty) return round;

    // Best-effort, like every other notification on this path: a failed inbox
    // row is not a reason to report a filed round as failed.
    try {
      final String recipient =
          amCustomer ? application.contractorPhone : askedService.customerPhone;
      await _notifications.createEvent(
        recipientPhone: recipient,
        event: kind == RoundKind.counter
            ? NotificationEvents.counterOfferProposed(
                byName: me.name,
                byPhone: me.phone,
                customerPhone: askedService.customerPhone,
                serviceDate: askedService.date,
                price: round.price,
              )
            : NotificationEvents.counterOfferSettled(
                accepted: kind == RoundKind.accepted,
                byName: me.name,
                byPhone: me.phone,
                customerPhone: askedService.customerPhone,
                serviceDate: askedService.date,
              ),
      );
    } catch (e, s) {
      _logError('fileQuoteRound.notify', e, s);
    }
    return round;
  }

  // ------------------------------------------------------- project review

  /// The admin queue's own list and cursor — see [ProjectsForReview].
  List<AskedService> projectsForReview = <AskedService>[];
  AskedServiceStatus projectReviewStatus = AskedServiceStatus.pending;
  bool _projectReviewCompleted = false;
  bool _loadingProjectReview = false;

  /// One page of projects awaiting (or refused by) review.
  ///
  /// Guarded against re-entry the way every list here is: a second call while
  /// one is in flight would walk the cursor twice and bill for a page nobody
  /// sees. Switching bucket resets — a cursor is a position in one ordered
  /// result set, and carrying it into another starts partway down a list it
  /// never read.
  Future<void> loadProjectsForReview({
    AskedServiceStatus? status,
    bool reset = false,
    bool more = false,
  }) async {
    final bool switched = status != null && status != projectReviewStatus;
    if (status != null) projectReviewStatus = status;
    if (_loadingProjectReview) return;

    final bool restart = reset || switched || !more;
    if (restart) {
      _projectReviewCompleted = false;
      projectsForReview = <AskedService>[];
    }
    if (_projectReviewCompleted && more) return;

    _loadingProjectReview = true;
    _safeEmit(ProjectsForReview(
      projectsForReview,
      _projectReviewCompleted,
      status: projectReviewStatus,
      loading: restart,
      loadingMore: more,
    ));

    String? error;
    try {
      final QueryPage page = await usersFirestore.paginateProjectsForReview(
        status: projectReviewStatus,
        reset: restart,
      );
      final List<AskedService> parsed = <AskedService>[];
      for (final PageRow row in page.wellFormed) {
        final AskedService? project = projectForReviewFrom(row);
        if (project == null) continue;
        parsed.add(project);
      }
      projectsForReview.addAll(parsed);
      _projectReviewCompleted = page.exhausted;
    } catch (e, st) {
      _logError('loadProjectsForReview', e, st);
      error = 'تعذر تحميل قائمة المراجعة';
    } finally {
      _loadingProjectReview = false;
      _safeEmit(ProjectsForReview(
        projectsForReview,
        _projectReviewCompleted,
        status: projectReviewStatus,
        error: error,
      ));
    }
  }

  /// Approves or refuses one project, and drops it out of the queue on screen.
  ///
  /// Removed locally rather than re-fetched: the row has just left the bucket
  /// being shown, and re-reading the page to learn that would bill for the
  /// whole page to remove one row from it.
  Future<bool> reviewProject({
    required AskedService project,
    required AskedServiceStatus status,
    String reviewNote = '',
  }) async {
    try {
      await usersFirestore.reviewAskedService(
        customerPhone: project.customerPhone,
        date: project.date,
        status: status,
        reviewNote: reviewNote,
      );
      project.status = status;
      project.reviewNote = reviewNote;
      projectsForReview.removeWhere((AskedService p) =>
          p.date == project.date && p.customerPhone == project.customerPhone);
      _safeEmit(ProjectsForReview(
        projectsForReview,
        _projectReviewCompleted,
        status: projectReviewStatus,
      ));
      return true;
    } catch (e, st) {
      _logError('reviewProject', e, st);
      return false;
    }
  }

  /// Saves an edited request in full, brief and all.
  ///
  /// [editAskedSeriveDetails] stays for the two callers that only ever move the
  /// paragraph and the photos; this is the whole-document path the six-step
  /// form uses, and the reason a customer who chose the wrong city no longer
  /// has to delete the request and lose its offers.
  ///
  /// The in-memory copies are replaced only after the write lands, exactly as
  /// every sibling in this file does it: a card that shows the new text whether
  /// or not the write succeeded is a card that lies about what the server holds.
  ///
  /// Applicants are told, because they priced against what this just changed:
  /// by the door on the API (0299), and by the phone on Firestore, where the
  /// notice is best-effort — a failed inbox row is not a reason to report a saved
  /// edit as failed.
  Future<bool> updateAskedServiceFromCubit(
    AskedService edited,
    BuildContext context,
  ) async {
    final UserModel? me = currentUserModel;
    if (me == null) return false;
    if (edited.customerPhone != me.phone) return false;
    lastRequestFailure = null;
    try {
      // Through the seam (H4g-2): D4 on the API, the document on Firestore.
      await _requests.updateContent(edited);

      for (final List<AskedService> list in <List<AskedService>>[
        askedServices,
        myAskedServices,
      ]) {
        // Both fields, as every sibling loop here compares: `askedServices` is
        // the global feed, and a date alone is not a key across customers.
        final int at = list.indexWhere((AskedService s) =>
            s.date == edited.date && s.customerPhone == edited.customerPhone);
        if (at >= 0) list[at] = edited;
      }
      _safeEmit(CustomersAskedServices(
          askedServices, _completedFor(_currentAskedServicesKey),
          filter: askedServicesFilter));
      _emitMyAskedServices();

      // The applicants with a stake are told by the door on the API (0299);
      // on Firestore the phone tells them, as it always has. Never both, or
      // every applicant hears of one edit twice.
      if (!_requests.applicantsAreTold) {
        await _notifyApplicants(
          customerPhone: me.phone,
          serviceDate: edited.date,
          event: NotificationEvents.requestEdited(
            customerName: me.name,
            customerPhone: me.phone,
            serviceDate: edited.date,
          ),
        );
      }
      return true;
    } catch (e, s) {
      _logError('updateAskedServiceFromCubit', e, s);
      // The form says why, in its own line (H4g-2) — the toast that used to
      // go here said only that, and the form then closed on top of it.
      lastRequestFailure = _failureToken(e);
      return false;
    }
  }

  /// Returns `true` only when the delete landed. The local list is mutated
  /// here, so callers must not follow this with a `paginate...` call — that
  /// paged forward and bought 15 unnecessary reads per delete.
  Future<bool> deleteGood(GoodModel goodModel) async {
    try {
      await usersFirestore.removeGood(goodModel);
      goods.removeWhere(
          (g) => g.phone == goodModel.phone && g.date == goodModel.date);
      _safeEmit(UserGoodsStates(goods: goods, completed: _completedFor(_goodsKey ?? '')));
      return true;
    } catch (e, s) {
      _logError('deleteGood', e, s);
      return false;
    }
  }

  // ===========================================================================
  // Notifications
  //
  // Every helper here is best-effort and never throws: the action each one
  // announces has already committed, so a failed inbox write must not be
  // reported to the user as a failed action. Failures are logged, not
  // swallowed silently.
  // ===========================================================================

  /// Announces [event] to one person.
  ///
  /// Skips the acting user: nobody needs to be told about their own action, and
  /// it would be a billed write to do it.
  Future<void> _notify({
    required String recipient,
    required NotificationEvent event,
  }) async {
    if (recipient.isEmpty || recipient == phone) return;
    try {
      await _notifications.createEvent(
        recipientPhone: recipient,
        event: event,
      );
    } catch (e, s) {
      _logError('_notify', e, s);
    }
  }

  /// Announces [event] to everyone who applied to [askedService].
  ///
  /// Costs one query (up to 50 documents) plus one write per applicant, which
  /// is why it is reserved for the three things that genuinely invalidate an
  /// offer somebody already made — the request being closed, re-scoped, or
  /// withdrawn — and is never attached to a view or a counter bump.
  ///
  /// [applications] lets a caller pass a list it has already paid for. The
  /// delete flow **must** use it: the applicants have to be read before the
  /// request goes away.
  Future<void> _notifyApplicants({
    required String customerPhone,
    required String serviceDate,
    required NotificationEvent event,
    List<ServiceApplication>? applications,
  }) async {
    try {
      final List<ServiceApplication> recipients = applications ??
          await usersFirestore.fetchAskedServiceApplications(
            customerPhone: customerPhone,
            serviceDate: serviceDate,
          );
      if (recipients.isEmpty) return;

      await _notifications.createEventForMany(
        recipients:
            recipients.map((ServiceApplication a) => a.contractorPhone),
        event: event,
        excludePhone: phone,
      );
    } catch (e, s) {
      _logError('_notifyApplicants', e, s);
    }
  }

  /// Reads the applicants for [askedService] without letting a failure reach
  /// the caller — used to capture them before a delete removes the request.
  Future<List<ServiceApplication>> _applicantsOrEmpty(
      AskedService askedService) async {
    try {
      return await usersFirestore.fetchAskedServiceApplications(
        customerPhone: askedService.customerPhone,
        serviceDate: askedService.date,
      );
    } catch (e, s) {
      _logError('_applicantsOrEmpty', e, s);
      return <ServiceApplication>[];
    }
  }

  /// Returns `true` only when the delete landed. See [deleteGood].
  Future<bool> deleteAskedService(AskedService askedService) async {
    lastRequestFailure = null;
    // On the API the withdrawal's door tells the applicants itself, in its own
    // transaction and BEFORE it withdraws (0300), so the phone reads nobody —
    // a Firestore read of the applicants here would read Firestore with the
    // API's address. On Firestore: read the applicants *before* the request is
    // removed — afterwards there is nothing left to read them from, and these
    // are precisely the people who need to hear that the job they bid on is gone.
    final bool doorTells = _requests.applicantsAreTold;
    final List<ServiceApplication> applicants =
        doorTells ? const <ServiceApplication>[] : await _applicantsOrEmpty(askedService);

    try {
      // Through the seam (H4h-3): D7 on the API, the document on Firestore.
      await _requests.withdraw(askedService);
      askedServices.removeWhere((s) =>
          s.customerPhone == askedService.customerPhone &&
          s.date == askedService.date);
      myAskedServices.removeWhere((s) =>
          s.customerPhone == askedService.customerPhone &&
          s.date == askedService.date);
      _safeEmit(CustomersAskedServices(askedServices, _completedFor(_currentAskedServicesKey),
          filter: askedServicesFilter));
      _emitMyAskedServices();

      if (!doorTells) {
        await _notifyApplicants(
          customerPhone: askedService.customerPhone,
          serviceDate: askedService.date,
          applications: applicants,
          event: NotificationEvents.requestWithdrawn(
            customerName: askedService.customerName,
            customerPhone: askedService.customerPhone,
          ),
        );
      }
      return true;
    } catch (e, s) {
      _logError('deleteAskedService', e, s);
      lastRequestFailure = _failureToken(e);
      return false;
    }
  }
}

/// One money figure the cubit will hand to Firestore: finite, non-negative,
/// capped at the same ceiling `firestore.rules` enforces.
num _safeMoney(num value) {
  if (!value.isFinite || value <= 0) return 0;
  return value > kMaxQuotePrice ? kMaxQuotePrice : value;
}
